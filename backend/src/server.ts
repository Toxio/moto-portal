import { readOAuthConfig } from './auth/oauth.js';
import { buildApp } from './app.js';
import { readConfig } from './config.js';
import { connectDatabase } from './database.js';

const { port, host, databaseUrl, draftOwner } = readConfig(process.env);
const database = connectDatabase(databaseUrl);
const app = await buildApp({
  draftOwner,
  oauth: readOAuthConfig(process.env),
  checkDatabase: database.check,
  prisma: database.prisma,
});
let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  try {
    await app.close();
  } finally {
    await database.prisma.$disconnect();
  }
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);

// Vercel binds the captured server after importing this module.
void app.listen({ host, port }).catch(async (error) => {
  app.log.error(error);
  await shutdown();
  process.exitCode = 1;
});
