// Prepare AdminJS while the build filesystem is writable, before the function starts.
process.env.NODE_ENV = 'production';
process.env.ADMIN_JS_TMP_DIR = 'dist/admin-assets';
const { buildApp } = await import('../dist/app.js');
const app = await buildApp({ checkDatabase: async () => {}, logger: false });
await app.close();
