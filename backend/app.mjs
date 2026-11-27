// Vercel's Fastify detection uses this entrypoint. The server starts from compiled JS.
import 'fastify';
import { accessSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Explicit paths let Vercel trace the assets that AdminJS and Rollup select dynamically.
const require = createRequire(import.meta.url);
if (process.platform === 'linux' && process.arch === 'x64') {
  require.resolve('@rollup/rollup-linux-x64-gnu');
}
accessSync(new URL('./dist/admin-assets/bundle.js', import.meta.url));
accessSync(new URL('./dist/admin/staff-home.js', import.meta.url));

process.env.ADMIN_JS_SKIP_BUNDLE = 'true';
process.env.ADMIN_JS_TMP_DIR = fileURLToPath(new URL('./dist/admin-assets', import.meta.url));
await import('./dist/server.js');
