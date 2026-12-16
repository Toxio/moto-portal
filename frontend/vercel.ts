// API_ORIGIN is the HTTPS origin of this environment's Fastify service.
const upstream = process.env.API_ORIGIN?.trim();
if (upstream) {
  const url = new URL(upstream);
  if (url.protocol !== 'https:' || url.origin !== upstream) {
    throw new Error('API_ORIGIN must be an HTTPS origin without a path or trailing slash');
  }
}

const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'CDN-Cache-Control': 'no-store',
  'x-vercel-enable-rewrite-caching': '0',
};

export const config = {
  framework: 'vite',
  routes: [
    // The API project owns the tagged photo cache so edits can purge it in one place.
    ...(upstream
      ? [
          {
            src: '^/(api/v1/listing-photos/[0-9a-fA-F-]{36}(?:/thumbnail)?)$',
            methods: ['GET', 'HEAD'],
            dest: upstream + '/$1',
            headers: { 'x-vercel-enable-rewrite-caching': '0' },
          },
          {
            src: '^/(api/v1/category-photos/[a-zA-Z0-9_-]+)$',
            methods: ['GET', 'HEAD'],
            dest: upstream + '/$1',
            headers: { 'x-vercel-enable-rewrite-caching': '1' },
          },
        ]
      : []),
    {
      src: '^/((?:api|admin)(?:/.*)?)$',
      ...(upstream ? { dest: upstream + '/$1' } : { status: 503 }),
      headers: privateHeaders,
    },
    { handle: 'filesystem' },
    { src: '^/.*$', methods: ['GET', 'HEAD'], dest: '/index.html' },
  ],
};
