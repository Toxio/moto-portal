// Vercel's Fastify detection uses this entrypoint. The server starts from compiled JS.
import 'fastify';
import { accessSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// AdminJS resolves these compiled assets dynamically. Keep them in the Vercel file trace.
accessSync(new URL('./dist/admin-assets/bundle.js', import.meta.url));
accessSync(new URL('./dist/admin/staff-home.js', import.meta.url));
accessSync(new URL('./dist/admin/dictionary-values.js', import.meta.url));
accessSync(new URL('./dist/admin/listing-category.js', import.meta.url));
accessSync(new URL('./dist/admin/premium-page.js', import.meta.url));
accessSync(new URL('./dist/admin/report-page.js', import.meta.url));
accessSync(new URL('./dist/admin/premium-sidebar.js', import.meta.url));
accessSync(new URL('./dist/admin/place-photo.js', import.meta.url));
accessSync(new URL('./dist/admin/event-photo-links.js', import.meta.url));
accessSync(new URL('./dist/admin/event-rejection-reason.js', import.meta.url));
// The design system may be installed in the backend or hoisted to the workspace root.
// Literal URLs let Vercel trace the browser bundle that AdminJS resolves at runtime.
if (
  !existsSync(
    new URL('./node_modules/@adminjs/design-system/bundle.production.js', import.meta.url),
  )
) {
  accessSync(
    new URL('../node_modules/@adminjs/design-system/bundle.production.js', import.meta.url),
  );
}

process.env.ADMIN_JS_SKIP_BUNDLE = 'true';
process.env.ADMIN_JS_TMP_DIR = fileURLToPath(new URL('./dist/admin-assets', import.meta.url));
await import('./dist/server.js');
