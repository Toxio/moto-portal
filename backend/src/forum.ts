import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import { prepareAttachment } from './community-chat.js';
import { mediaStorageBudget, storedMediaBytes } from './media-budget.js';
import { getSession, requireSession } from './auth/session.js';
import { DraftError } from './drafts/access.js';
import { checkSubmissionText } from './drafts/text-moderation.js';
import { countAttempt } from './rate-limit.js';

const root = '/api/v1/forum';
const categories = ['general', 'repair', 'tuning', 'gear', 'travel', 'clubs'];
const id = { type: 'integer', minimum: 1, maximum: 2147483647 };
const category = { type: 'string', enum: categories };
const text = (maxLength: number) => ({ type: 'string', pattern: '\\S', maxLength });
const object = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const params = object({ id });
const pageSchema = object({ page: { type: 'integer', minimum: 1, maximum: 100000 } }, []);
const pageSize = 25;
const editWindow = 24 * 60 * 60 * 1000;
const revisionSchema = { type: 'integer', minimum: 0, maximum: 2147483647 };
const select = {
  revision: true,
  editedAt: true,
  id: true,
  category: true,
  parentId: true,
  title: true,
  body: true,
  pinned: true,
  locked: true,
  createdAt: true,
  author: { select: { nickname: true } },
  photo: { select: { width: true, height: true } },
  _count: { select: { likes: true, replies: { where: { hidden: false } } } },
} as const;
const missing = () => new DraftError(404, 'NOT_FOUND', 'Публикация недоступна.');
type Page = { page?: number };
function windowFor(page = 1) {
  return { skip: (page - 1) * pageSize, take: pageSize + 1 };
}
function pageOf<T>(rows: T[]) {
  return { items: rows.slice(0, pageSize), more: rows.length > pageSize };
}

// Serialize report submissions with decisions on the same publication.
async function lockEntry(tx: Prisma.TransactionClient, entryId: number) {
  await tx.$queryRaw`SELECT id FROM forum_entries WHERE id = ${entryId} FOR UPDATE`;
}

type Attachment = Awaited<ReturnType<typeof prepareAttachment>>;
async function attachPhoto(tx: Prisma.TransactionClient, entryId: number, photo?: Attachment) {
  if (!photo) return;
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(7408, 1)`;
  const { image, thumbnail, width, height } = photo;
  if (
    (await storedMediaBytes(tx)) + BigInt(image.length + thumbnail.length) >
    BigInt(mediaStorageBudget())
  )
    throw new DraftError(507, 'MEDIA_STORAGE_FULL', 'Хранилище фотографий заполнено.');
  await tx.forumPhoto.create({ data: { entryId, image, thumbnail, width, height } });
}
const visible = { hidden: false, OR: [{ parentId: null }, { parent: { hidden: false } }] };
const photoSchema = { type: 'string', maxLength: 4200000 };
export function registerForum(app: FastifyInstance, db: PrismaClient) {
  async function member(req: FastifyRequest) {
    const session = await requireSession(db, req);
    if (session.user.forumMutedUntil && session.user.forumMutedUntil > new Date())
      throw new DraftError(403, 'FORUM_MUTED', 'Публикации на форуме временно ограничены.');
    return session;
  }
  const staffAuthor = { select: { nickname: true, role: true, forumMutedUntil: true } } as const;
  async function staff(req: FastifyRequest) {
    const session = await requireSession(db, req);
    if (session.user.role !== 'admin')
      throw new DraftError(403, 'FORBIDDEN', 'Доступ только для администратора.');
    return session.userId;
  }
  app.get(root + '/categories', async () => {
    const counts = await db.forumEntry.groupBy({
      by: ['category'],
      where: { parentId: null, hidden: false },
      _count: true,
    });
    return categories.map((key) => ({
      key,
      count: counts.find((c) => c.category === key)?._count ?? 0,
    }));
  });
  app.get<{ Params: { category: string }; Querystring: Page }>(
    root + '/categories/:category',
    { schema: { params: object({ category }), querystring: pageSchema } },
    async (req) =>
      pageOf(
        await db.forumEntry.findMany({
          where: { category: req.params.category, parentId: null, hidden: false },
          select,
          orderBy: [{ pinned: 'desc' }, { activity: 'desc' }, { id: 'desc' }],
          ...windowFor(req.query.page),
        }),
      ),
  );
  app.get<{ Params: { id: number }; Querystring: Page }>(
    root + '/topics/:id',
    { schema: { params, querystring: pageSchema } },
    async (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      const viewer = await getSession(db, req);
      const detail = {
        ...select,
        authorId: true,
        ...(viewer?.user.role === 'admin' && { author: staffAuthor }),
        likes: { where: { userId: viewer?.userId ?? '' }, select: { entryId: true } },
      };
      const topic = await db.forumEntry.findFirst({
        where: { id: req.params.id, parentId: null, hidden: false },
        select: detail,
      });
      if (!topic) throw missing();
      const rows = await db.forumEntry.findMany({
        where: { parentId: topic.id, hidden: false, parent: { hidden: false } },
        select: detail,
        orderBy: { id: 'asc' },
        ...windowFor(req.query.page),
      });
      function present({ authorId, ...entry }: (typeof rows)[number]) {
        const deadline = entry.createdAt.getTime() + editWindow;
        return {
          ...entry,
          editUntil:
            viewer?.userId === authorId &&
            !topic!.locked &&
            !(viewer?.user.forumMutedUntil && viewer.user.forumMutedUntil > new Date()) &&
            Date.now() < deadline
              ? deadline
              : null,
        };
      }
      return { topic: present(topic), ...pageOf(rows.map(present)) };
    },
  );
  app.post<{ Body: { title: string; body: string; category: string; photo?: string } }>(
    root + '/topics',
    {
      bodyLimit: 4300000,
      schema: {
        body: object({ title: text(150), body: text(8000), category, photo: photoSchema }, [
          'title',
          'body',
          'category',
        ]),
      },
    },
    async (req) => {
      const { userId } = await member(req);
      await countAttempt(db, 'forum-topic', userId, 8);
      const { title, body, category } = req.body;
      checkSubmissionText({ title, description: body });
      const photo = req.body.photo ? await prepareAttachment(req.body.photo) : undefined;
      return db.$transaction(async (tx) => {
        const entry = await tx.forumEntry.create({
          data: { authorId: userId, title: title.trim(), body: body.trim(), category },
          select: { id: true },
        });
        await attachPhoto(tx, entry.id, photo);
        return entry;
      });
    },
  );
  app.post<{ Params: { id: number }; Body: { body: string; photo?: string } }>(
    root + '/topics/:id/replies',
    {
      bodyLimit: 4300000,
      schema: { params, body: object({ body: text(8000), photo: photoSchema }, ['body']) },
    },
    async (req) => {
      const { userId } = await member(req);
      await countAttempt(db, 'forum-reply', userId, 40);
      const body = req.body.body.trim();
      checkSubmissionText({ title: '', description: body });
      const photo = req.body.photo ? await prepareAttachment(req.body.photo) : undefined;
      return db.$transaction(async (tx) => {
        const updated = await tx.forumEntry.updateMany({
          where: { id: req.params.id, parentId: null, hidden: false, locked: false },
          data: { activity: new Date() },
        });
        if (!updated.count) throw new DraftError(409, 'TOPIC_CLOSED', 'Тема закрыта для ответов.');
        const topic = await tx.forumEntry.findUniqueOrThrow({ where: { id: req.params.id } });
        const entry = await tx.forumEntry.create({
          data: { category: topic.category, parentId: topic.id, authorId: userId, body },
        });
        await attachPhoto(tx, entry.id, photo);
        const total = await tx.forumEntry.count({ where: { parentId: topic.id, hidden: false } });
        return { page: Math.ceil(total / pageSize) };
      });
    },
  );
  app.patch<{
    Params: { id: number };
    Body: { revision: number; title?: string; body: string; photo?: string | null };
  }>(
    root + '/entries/:id',
    {
      bodyLimit: 4300000,
      schema: {
        params,
        body: object(
          {
            revision: revisionSchema,
            title: text(150),
            body: text(8000),
            photo: { type: ['string', 'null'], maxLength: photoSchema.maxLength },
          },
          ['body', 'revision'],
        ),
      },
    },
    async (req) => {
      const { userId } = await member(req);
      const target = await db.forumEntry.findFirst({
        where: { id: req.params.id, authorId: userId, ...visible },
        select: { id: true, parentId: true },
      });
      if (!target) throw missing();
      const { revision, photo } = req.body;
      const title = req.body.title?.trim(),
        body = req.body.body.trim();
      if (target.parentId === null ? !title : title !== undefined)
        throw new DraftError(400, 'INVALID_TITLE', 'Проверьте название темы.');
      checkSubmissionText({ title: title ?? '', description: body });
      await countAttempt(db, 'forum-edit', userId, 60);
      const attachment = typeof photo === 'string' ? await prepareAttachment(photo) : undefined;
      return db.$transaction(async (tx) => {
        await lockEntry(tx, target.parentId ?? target.id);
        if (target.parentId) await lockEntry(tx, target.id);
        const entry = await tx.forumEntry.findFirst({
          where: { id: target.id, authorId: userId, ...visible },
          include: { parent: { select: { locked: true } } },
        });
        if (!entry) throw missing();
        if (entry.locked || entry.parent?.locked)
          throw new DraftError(409, 'TOPIC_CLOSED', 'Тема закрыта для ответов.');
        if (Date.now() >= entry.createdAt.getTime() + editWindow)
          throw new DraftError(403, 'EDIT_EXPIRED', 'Срок редактирования истёк.');
        if (entry.revision !== revision)
          throw new DraftError(
            409,
            'REVISION_CHANGED',
            'Публикация изменилась. Откройте её заново.',
          );
        if (photo !== undefined) {
          await tx.forumPhoto.deleteMany({ where: { entryId: entry.id } });
          await attachPhoto(tx, entry.id, attachment);
        }
        await tx.forumEntry.update({
          where: { id: entry.id },
          data: { body, title, editedAt: new Date(), revision: { increment: 1 } },
        });
        return { ok: true };
      });
    },
  );
  app.post<{ Params: { id: number }; Body: { reason: string; revision?: number } }>(
    root + '/entries/:id/report',
    {
      schema: { params, body: object({ reason: text(500), revision: revisionSchema }, ['reason']) },
    },
    async (req) => {
      const { userId } = await member(req);
      await countAttempt(db, 'forum-report', userId, 20);
      await db.$transaction(async (tx) => {
        await lockEntry(tx, req.params.id);
        const entry = await tx.forumEntry.findFirst({
          where: { id: req.params.id, ...visible },
          select: { id: true, revision: true },
        });
        if (!entry) throw missing();
        if (req.body.revision !== undefined && req.body.revision !== entry.revision)
          throw new DraftError(
            409,
            'REVISION_CHANGED',
            'Публикация изменилась. Откройте её заново.',
          );
        const version = { entryId: entry.id, revision: entry.revision };
        if (
          !(await tx.forumReportedVersion.findUnique({
            where: { entryId_revision: version },
            select: { entryId: true },
          }))
        ) {
          await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(7408, 1)`;
          await tx.$executeRaw`INSERT INTO forum_reported_versions ("entryId", revision, title, body, image)
            SELECT e.id, e.revision, e.title, e.body, p.image FROM forum_entries e
            LEFT JOIN forum_photos p ON p."entryId" = e.id WHERE e.id = ${entry.id}`;
          if ((await storedMediaBytes(tx)) > BigInt(mediaStorageBudget()))
            throw new DraftError(507, 'MEDIA_STORAGE_FULL', 'Хранилище фотографий заполнено.');
        }
        const key = { entryId: entry.id, reporterId: userId, reportedRevision: entry.revision };
        await tx.forumReport.upsert({
          where: { entryId_reporterId_reportedRevision: key },
          create: { ...key, reason: req.body.reason.trim() },
          update: { reason: req.body.reason.trim() },
        });
      });
      return { ok: true };
    },
  );
  app.get<{ Params: { id: number; revision: number; part: 'content' | 'photo' } }>(
    root + '/entries/:id/reported/:revision/:part',
    {
      schema: {
        params: object({
          id,
          revision: revisionSchema,
          part: { type: 'string', enum: ['content', 'photo'] },
        }),
      },
    },
    async (req, reply) => {
      await staff(req);
      reply.header('Cache-Control', 'private, no-store');
      const { id: entryId, revision, part } = req.params;
      if (part === 'photo') {
        const snapshot = await db.forumReportedVersion.findUnique({
          where: { entryId_revision: { entryId, revision } },
          select: { image: true },
        });
        if (!snapshot?.image) throw missing();
        return reply.type('image/webp').send(Buffer.from(snapshot.image));
      }
      const [snapshot] = await db.$queryRaw<
        { title: string | null; body: string; hasPhoto: boolean }[]
      >`SELECT title, body, image IS NOT NULL AS "hasPhoto" FROM forum_reported_versions WHERE "entryId"=${entryId} AND revision=${revision}`;
      if (!snapshot) throw missing();
      return snapshot;
    },
  );
  app.get<{ Querystring: Page & { view: 'reports' | 'hidden' } }>(
    root + '/moderation',
    {
      schema: {
        querystring: object(
          { ...pageSchema.properties, view: { enum: ['reports', 'hidden'], type: 'string' } },
          ['view'],
        ),
      },
    },
    async (req, reply) => {
      await staff(req);
      reply.header('Cache-Control', 'private, no-store');
      const result = pageOf(
        await db.forumEntry.findMany({
          where: req.query.view === 'hidden' ? { hidden: true } : { reports: { some: {} } },
          select: {
            ...select,
            hidden: true,
            moderationNote: true,
            author: staffAuthor,
            reports: {
              select: { reason: true, reportedRevision: true },
              orderBy: { createdAt: 'desc' },
            },
          },
          orderBy: { id: 'desc' },
          ...windowFor(req.query.page),
        }),
      );
      if (req.query.view !== 'hidden' || !result.items.length) return result;
      const decisions = await db.staffAuditLog.findMany({
        where: {
          resource: 'ForumEntry',
          action: 'hide',
          recordId: { in: result.items.map((e) => String(e.id)) },
        },
        distinct: ['recordId'],
        orderBy: [{ recordId: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
        select: { recordId: true, forumContext: true },
      });
      const contexts = new Map(decisions.map((d) => [d.recordId, d.forumContext]));
      return {
        ...result,
        items: result.items.map((e) => ({ ...e, decision: contexts.get(String(e.id)) })),
      };
    },
  );
  app.get<{ Querystring: Page }>(
    root + '/moderation/history',
    { schema: { querystring: pageSchema } },
    async (req, reply) => {
      await staff(req);
      reply.header('Cache-Control', 'private, no-store');
      return pageOf(
        await db.staffAuditLog.findMany({
          where: { resource: { in: ['ForumEntry', 'ForumMember'] } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            action: true,
            recordId: true,
            resource: true,
            createdAt: true,
            forumContext: true,
          },
          ...windowFor(req.query.page),
        }),
      );
    },
  );
  app.get<{ Params: { id: number; variant: 'thumb' | 'full' } }>(
    root + '/entries/:id/photo/:variant',
    { schema: { params: object({ id, variant: { type: 'string', enum: ['thumb', 'full'] } }) } },
    async (req, reply) => {
      const viewer = await getSession(db, req);
      const where = {
        entryId: req.params.id,
        ...(viewer?.user.role === 'admin' ? {} : { entry: visible }),
      };
      const photo =
        req.params.variant === 'thumb'
          ? (await db.forumPhoto.findFirst({ where, select: { thumbnail: true } }))?.thumbnail
          : (await db.forumPhoto.findFirst({ where, select: { image: true } }))?.image;
      if (!photo) throw missing();
      return reply
        .header('Cache-Control', 'private, no-store')
        .type('image/webp')
        .send(Buffer.from(photo));
    },
  );
  app.post<{ Params: { id: number }; Body: { liked: boolean } }>(
    root + '/entries/:id/like',
    { schema: { params, body: object({ liked: { type: 'boolean' } }) } },
    async (req) => {
      const { userId } = await member(req);
      const entry = await db.forumEntry.findFirst({
        where: { id: req.params.id, ...visible },
        select: { id: true },
      });
      if (!entry) throw missing();
      const key = { entryId: entry.id, userId };
      if (req.body.liked)
        await db.forumLike.upsert({ where: { entryId_userId: key }, create: key, update: {} });
      else await db.forumLike.deleteMany({ where: key });
      return { ok: true };
    },
  );
  const actions = [
    'pin',
    'unpin',
    'lock',
    'unlock',
    'hide',
    'restore',
    'dismiss',
    'mute',
    'unmute',
  ] as const;
  app.post<{ Params: { id: number }; Body: { action: (typeof actions)[number]; reason?: string } }>(
    root + '/entries/:id/moderate',
    {
      schema: {
        params,
        body: object({ action: { type: 'string', enum: actions }, reason: text(500) }, ['action']),
      },
    },
    async (req) => {
      const actorId = await staff(req);
      const { action, reason } = req.body;
      if ((action === 'hide' || action === 'mute') && !reason?.trim())
        throw new DraftError(400, 'REASON_REQUIRED', 'Укажите причину.');
      return db.$transaction(async (tx) => {
        await lockEntry(tx, req.params.id);
        const entry = await tx.forumEntry.findUnique({ where: { id: req.params.id } });
        if (!entry) throw missing();
        if (entry.parentId && ['lock', 'unlock', 'pin', 'unpin'].includes(action)) throw missing();
        if (action === 'mute' || action === 'unmute') {
          const updated = await tx.user.updateMany({
            where: { id: entry.authorId, role: { not: 'admin' } },
            data: {
              forumMutedUntil: action === 'mute' ? new Date(Date.now() + 7 * 86400000) : null,
            },
          });
          if (!updated.count) throw new DraftError(400, 'INVALID_TARGET', 'Действие недоступно.');
        } else {
          const changes = {
            pin: { pinned: true },
            unpin: { pinned: false },
            lock: { locked: true },
            unlock: { locked: false },
            hide: { hidden: true, moderationNote: reason?.trim() },
            restore: { hidden: false },
            dismiss: {},
          };
          if (action !== 'dismiss')
            await tx.forumEntry.update({ where: { id: entry.id }, data: changes[action] });
        }
        const reports = await tx.forumReport.findMany({
          where: { entryId: entry.id },
          select: { reporterId: true, reason: true, createdAt: true, reportedRevision: true },
          orderBy: [{ createdAt: 'asc' }, { reporterId: 'asc' }],
        });
        const memberAction = action === 'mute' || action === 'unmute';
        await tx.staffAuditLog.create({
          data: {
            actorId,
            action,
            resource: memberAction ? 'ForumMember' : 'ForumEntry',
            recordId: memberAction ? entry.authorId : String(entry.id),
            forumContext: {
              entryId: entry.id,
              category: entry.category,
              topicId: entry.parentId ?? entry.id,
              excerpt: entry.title ?? entry.body.slice(0, 160),
              reason: reason?.trim() || null,
              reports: reports.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
            },
          },
        });
        if (reports.length && (action === 'hide' || action === 'dismiss'))
          await tx.forumReport.deleteMany({ where: { entryId: entry.id } });
        return { ok: true };
      });
    },
  );
}
