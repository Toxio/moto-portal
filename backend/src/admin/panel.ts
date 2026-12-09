import { registerReportQueue } from './report-queue.js';
import { fileURLToPath } from 'node:url';
import AdminJS, { ComponentLoader } from 'adminjs';
import { buildRouter } from '@adminjs/fastify';
import type { PrismaClient, UserRole } from '@prisma/client';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { getSession, hasCsrfProof } from '../auth/session.js';
import { DraftError } from '../drafts/access.js';
import { adminLocale } from './locale.js';
import { adminResources, canUseAdminAction } from './resources.js';

import { registerPremiumQueue } from './premium-queue.js';

const rootPath = '/admin';
const listingsPath = rootPath + '/resources/Listing';

function canOpenRoute(request: FastifyRequest, role: UserRole) {
  const route = request.routeOptions.url ?? '';
  const { resourceId, action, recordId } = request.params as {
    resourceId?: string;
    action?: string;
    recordId?: string;
  };
  if (route === '/admin/premium-queue' || route === '/admin/report-queue') return true;
  if (route === '/admin/pages/:pageName')
    return ['Premium', 'Reports'].includes((request.params as { pageName: string }).pageName);
  if (!resourceId)
    return (
      route === rootPath ||
      route === rootPath + '/' ||
      route.startsWith(rootPath + '/frontend/assets/')
    );
  const operation = action ?? (route.includes('/search') ? 'search' : 'list');
  if (!canUseAdminAction(role, resourceId, operation)) return false;
  if (operation === 'delete')
    return !!recordId && request.method === 'POST' && route.includes('/records/');
  if (
    route.includes('/bulk/') ||
    (request.method !== 'GET' &&
      !(request.method === 'POST' && (operation === 'edit' || operation === 'new')))
  )
    return false;
  return recordId
    ? operation === 'show' || operation === 'edit'
    : operation === 'list' || operation === 'search' || operation === 'new';
}

export async function registerAdmin(app: FastifyInstance, db: PrismaClient, publicOrigin: string) {
  const loader = new ComponentLoader();
  const dictionaryValues = loader.add(
    'DictionaryValues',
    fileURLToPath(new URL('./dictionary-values', import.meta.url)),
  );
  const listingCategory = loader.add(
    'ListingCategory',
    fileURLToPath(new URL('./listing-category', import.meta.url)),
  );
  const eventPhotos = loader.add(
    'EventPhotoLinks',
    fileURLToPath(new URL('./event-photo-links', import.meta.url)),
  );
  const rejectionReason = loader.add(
    'EventRejectionReason',
    fileURLToPath(new URL('./event-rejection-reason', import.meta.url)),
  );
  const placePhoto = loader.add(
    'PlacePhoto',
    fileURLToPath(new URL('./place-photo', import.meta.url)),
  );
  loader.override('SidebarPages', fileURLToPath(new URL('./premium-sidebar', import.meta.url)));
  const admin = new AdminJS({
    rootPath,
    loginPath: '/profile',
    logoutPath: '/profile',
    resources: adminResources(
      db,
      dictionaryValues,
      eventPhotos,
      rejectionReason,
      placePhoto,
      listingCategory,
    ),
    pages: {
      Reports: {
        icon: 'Flag',
        component: loader.add(
          'ListingReports',
          fileURLToPath(new URL('./report-page', import.meta.url)),
        ),
      },
      Premium: {
        icon: 'Star',
        component: loader.add(
          'PremiumQueue',
          fileURLToPath(new URL('./premium-page', import.meta.url)),
        ),
      },
    },
    componentLoader: loader,
    dashboard: {
      component: loader.add('StaffHome', fileURLToPath(new URL('./staff-home', import.meta.url))),
    },
    branding: { companyName: 'La Moto', logo: false, withMadeWithLove: false },
    locale: adminLocale,
  });

  // The Fastify adapter starts the production bundle asynchronously. Wait for the same build before serving.
  const initialize = admin.initialize.bind(admin);
  let ready: Promise<void> | undefined;
  admin.initialize = () => (ready ??= initialize());

  await app.register(async (panel) => {
    panel.decorateRequest('session');
    panel.addHook('onRoute', (route) => {
      route.schema = { ...route.schema, hide: true };
    });
    panel.addHook('onSend', async (_request, reply, payload) => {
      const mime = String(reply.getHeader('content-type') ?? '').split(';')[0];
      if (mime === 'text/javascript' || mime === 'application/javascript')
        reply.type(mime + '; charset=utf-8');
      if (mime !== 'text/html') return payload;
      reply.type('text/html; charset=utf-8');
      // AdminJS places the encoding declaration after its large inline translation store.
      if (typeof payload !== 'string') return payload;
      return payload
        .replace('</script>\n      <meta charset="utf-8">', '</script>')
        .replace(/^(\s*<!doctype html>\s*<html[^>]*>\s*<head>)/i, '$1<meta charset="utf-8">');
    });
    panel.addHook('onRequest', async (request, reply) => {
      reply.header('cache-control', 'private, no-store');
      const route = request.routeOptions.url ?? '';
      const htmlPage =
        !route.startsWith(rootPath + '/api/') &&
        !route.startsWith(rootPath + '/frontend/') &&
        request.headers.accept?.includes('text/html');
      const session = await getSession(db, request);
      if (!session) {
        if (htmlPage) return reply.redirect('/profile');
        throw new DraftError(401, 'AUTHENTICATION_REQUIRED', 'Войдите в аккаунт.');
      }
      const { user } = session;
      if (user.role !== 'admin' || !canOpenRoute(request, user.role)) {
        if (htmlPage)
          return reply
            .code(403)
            .type('text/html; charset=utf-8')
            .send(
              '<!doctype html><html lang="ru"><meta charset="utf-8"><title>Доступ ограничен — La Moto</title><h1>Доступ ограничен</h1><p>Для этого раздела нужны права администратора.</p><a href="/profile">В личный кабинет</a></html>',
            );
        throw new DraftError(403, 'FORBIDDEN', 'Недостаточно прав для этого действия.');
      }
      if (request.method === 'POST') {
        const origin = request.headers.origin;
        const serverOrigin = new URL(request.protocol + '://' + request.host).origin;
        // AdminJS submits same-origin multipart forms. Programmatic clients use the portal CSRF token.
        if (
          request.headers['sec-fetch-site'] === 'cross-site' ||
          (origin
            ? origin !== publicOrigin && origin !== serverOrigin
            : !hasCsrfProof(request, session.csrfToken))
        ) {
          throw new DraftError(403, 'CSRF_INVALID', 'Недопустимый источник запроса.');
        }
      }
      if (route === rootPath || route === rootPath + '/') return reply.redirect(listingsPath);
      // The official Fastify adapter reads the current admin from this request-local object.
      // Its SSR serializes this label into an inline script, so discard HTML delimiters.
      request.setDecorator('session', {
        adminUser: { id: user.id, role: user.role, email: user.nickname.replace(/[<>]/g, '') },
      });
    });
    panel.get(rootPath + '/', async (_request, reply) => reply.redirect(listingsPath));
    registerPremiumQueue(panel, db);
    registerReportQueue(panel, db);
    await buildRouter(admin, panel);
    await admin.initialize();
  });
}
