export type DevDraftOwner = 'dev-a' | 'dev-b';

export function isLoopback(host: string) {
  return ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host);
}

export function databaseUrl(value: string | undefined): string {
  const url = value && URL.canParse(value) ? new URL(value) : null;
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    url.pathname.length < 2
  ) {
    throw new Error('DATABASE_URL must be a PostgreSQL URL with a host and database name');
  }
  return url.href;
}

export function readConfig(env: NodeJS.ProcessEnv) {
  const port = Number(env.PORT ?? '3001');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }
  const host = env.HOST || '127.0.0.1';
  const owner = env.DEV_DRAFT_OWNER;
  let draftOwner: DevDraftOwner | undefined;
  if (owner) {
    if (!['development', 'test'].includes(env.NODE_ENV ?? '') || !isLoopback(host))
      throw new Error('DEV_DRAFT_OWNER requires a loopback HOST and NODE_ENV=development or test');
    if (owner !== 'dev-a' && owner !== 'dev-b')
      throw new Error('DEV_DRAFT_OWNER must be dev-a or dev-b');
    draftOwner = owner;
  }
  return {
    host,
    draftOwner,
    port,
    databaseUrl: databaseUrl((env.VERCEL === '1' && env.DATABASE_URL_POOLED) || env.DATABASE_URL),
  };
}
