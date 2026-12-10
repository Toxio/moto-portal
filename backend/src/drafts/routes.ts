import { Prisma } from '@prisma/client';
import { types } from '../catalog.js';
import { checkSubmissionText } from './text-moderation.js';
import { requireSession } from '../auth/session.js';
import { isDeepStrictEqual } from 'node:util';
import type { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { DraftError, lockOwnedDraft, requireActiveVersion } from './access.js';
import {
  cleanAnswer,
  getDraftDto,
  invalidField,
  listingFromDraft,
  mediaUrl,
  mergeAnswer,
} from './data.js';
import {
  draftFieldsSchema,
  draftParams,
  draftResponse,
  draftSchema,
  idResponse,
  messageBody,
  versionBody,
  type DraftFields,
} from './schema.js';

interface WithId {
  Params: { id: string };
}
interface WithVersion extends WithId {
  Body: { version: number };
}
interface WithMessage extends WithVersion {
  Body: { version: number; clientMessageId: string; fields: DraftFields };
}

export function registerDrafts(app: FastifyInstance, db: PrismaClient) {
  app.addSchema(draftFieldsSchema);
  app.addSchema(draftSchema);
  const prefix = '/api/v1/listing-drafts';

  app.post<{ Querystring: Pick<DraftFields, 'type'> }>(
    prefix,
    {
      schema: {
        operationId: 'startListingDraft',
        querystring: { type: 'object', properties: { type: { type: 'string', enum: types } } },
        response: draftResponse,
      },
    },
    async (request) => {
      const { id: ownerId, contactName, phone, allowTelegram, allowViber } = (await requireSession(db, request)).user;
      return db.$transaction(async (tx) => {
        // Serialize concurrent opens even when there is no draft row to lock yet.
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${ownerId}))`;
        const { type } = request.query;
        const filter = type ? Prisma.sql`AND (fields->>'type' = ${type} OR fields->>'type' IS NULL)` : Prisma.empty;
        const [active] = await tx.$queryRaw<{ id: string; fields: DraftFields }[]>`
          SELECT id, fields FROM "listing_drafts"
          WHERE "ownerId" = ${ownerId} AND status = 'active' ${filter}
          ORDER BY (fields->>'type' IS NOT NULL) DESC, "updatedAt" DESC, id LIMIT 1 FOR UPDATE
        `;
        if (active) {
          if (type && !active.fields.type) {
            await tx.listingDraft.update({
              where: { id: active.id },
              data: { fields: { ...active.fields, type }, version: { increment: 1 } },
            });
          }
          return getDraftDto(tx, active.id);
        }
        const draft = await tx.listingDraft.create({
          data: {
            ownerId,
            fields: {
              ...(type && { type }),
              ...(allowTelegram && { allowTelegram }),
              ...(allowViber && { allowViber }),
              ...(phone && { phone }),
              ...(contactName && { contactName }),
            },
            conversation: { create: {} },
          },
        });
        return getDraftDto(tx, draft.id);
      });
    },
  );

  app.get<WithId>(
    prefix + '/:id',
    {
      schema: { operationId: 'getListingDraft', params: draftParams, response: draftResponse },
    },
    async (request) => {
      const ownerId = (await requireSession(db, request)).user.id;
      return db.$transaction(async (tx) => {
        await lockOwnedDraft(tx, request.params.id, ownerId);
        return getDraftDto(tx, request.params.id);
      });
    },
  );

  app.post<WithMessage>(
    prefix + '/:id/messages',
    {
      schema: {
        operationId: 'answerListingDraft',
        params: draftParams,
        body: messageBody,
        response: draftResponse,
      },
      preValidation: async (request) => {
        // Price is a JSON number. Prevent Ajv from converting null or a boolean to a valid price.
        const price = request.body?.fields?.price;
        if (price !== undefined && typeof price !== 'number')
          invalidField('price', 'Введите цену числом.');
        const mileage = request.body?.fields?.mileageKm;
        if (mileage != null && typeof mileage !== 'number')
          invalidField('mileageKm', 'Введите пробег целым числом километров.');
      },
    },
    async (request) => {
      const ownerId = (await requireSession(db, request)).user.id;
      const { version, clientMessageId } = request.body;
      const answer = cleanAnswer(request.body.fields);
      return db.$transaction(async (tx) => {
        if (answer.type) await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${ownerId}))`;
        const draft = await lockOwnedDraft(tx, request.params.id, ownerId);
        const conversation = await tx.conversation.findUniqueOrThrow({
          where: { draftId: draft.id },
        });
        const previous = await tx.message.findUnique({
          where: {
            conversationId_clientMessageId: { conversationId: conversation.id, clientMessageId },
          },
        });
        if (previous) {
          if (!isDeepStrictEqual(previous.fields, answer))
            throw new DraftError(
              409,
              'MESSAGE_ID_REUSED',
              'Этот ответ уже сохранён с другими значениями.',
            );
          return getDraftDto(tx, draft.id);
        }
        requireActiveVersion(draft, version);
        if (answer.type && answer.type !== (draft.fields as DraftFields).type) {
          const existing = await tx.listingDraft.findFirst({
            where: { ownerId, status: 'active', fields: { path: ['type'], equals: answer.type } },
            select: { id: true },
          });
          if (existing) throw new DraftError(409, 'DRAFT_TYPE_EXISTS', 'В этом разделе уже есть черновик.');
        }
        checkSubmissionText(answer);
        const fields = await mergeAnswer(tx, draft.fields as DraftFields, answer);
        await tx.message.create({
          data: {
            conversationId: conversation.id,
            clientMessageId,
            fields: answer,
            version: version + 1,
          },
        });
        await tx.listingDraft.update({
          where: { id: draft.id },
          data: { version: { increment: 1 }, fields },
        });
        return getDraftDto(tx, draft.id);
      });
    },
  );

  app.delete<WithVersion>(
    prefix + '/:id',
    {
      schema: {
        operationId: 'cancelListingDraft',
        params: draftParams,
        body: versionBody,
        response: { ...draftResponse, 200: idResponse('id') },
      },
    },
    async (request) => {
      const ownerId = (await requireSession(db, request)).user.id;
      return db.$transaction(async (tx) => {
        const draft = await lockOwnedDraft(tx, request.params.id, ownerId);
        if (draft.status !== 'cancelled') {
          requireActiveVersion(draft, request.body.version);
          await tx.listingDraft.update({
            where: { id: draft.id },
            data: { status: 'cancelled', version: { increment: 1 } },
          });
        }
        return { id: draft.id };
      });
    },
  );

  app.post<WithVersion>(
    prefix + '/:id/publish',
    {
      schema: {
        operationId: 'publishListingDraft',
        params: draftParams,
        body: versionBody,
        response: { ...draftResponse, 200: idResponse('listingId') },
      },
    },
    async (request) => {
      const ownerId = (await requireSession(db, request)).user.id;
      return db.$transaction(async (tx) => {
        const draft = await lockOwnedDraft(tx, request.params.id, ownerId);
        if (draft.listingId) return { listingId: draft.listingId };
        requireActiveVersion(draft, request.body.version);
        const photos = await tx.media.findMany({
          where: { draftId: draft.id, status: { not: 'removed' } },
          orderBy: [{ position: 'asc' }, { id: 'asc' }],
        });
        if (
          (!photos.length && (draft.fields as DraftFields).type !== 'motorcycle') ||
          photos.some((photo) => photo.status !== 'ready')
        )
          invalidField('media', 'Загрузите фотографии или удалите незавершённые загрузки.');
        checkSubmissionText(draft.fields as DraftFields);
        const data = listingFromDraft(
          draft.fields as DraftFields,
          ownerId,
          photos.map((photo) => mediaUrl(photo.id)),
        );
        const listing = await tx.listing.create({ data });
        await tx.listingDraft.update({
          where: { id: draft.id },
          data: { listingId: listing.id, status: 'published', version: { increment: 1 } },
        });
        return { listingId: listing.id };
      });
    },
  );
}
