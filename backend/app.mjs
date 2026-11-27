// Vercel's Fastify detection uses this entrypoint. The server starts from compiled JS.
import 'fastify';
import { fileURLToPath } from 'node:url';

process.env.ADMIN_JS_SKIP_BUNDLE = 'true';
process.env.ADMIN_JS_TMP_DIR = fileURLToPath(new URL('./dist/admin-assets', import.meta.url));
await import('./dist/server.js');
