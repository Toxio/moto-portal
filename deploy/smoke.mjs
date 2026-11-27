// Run against the browser's origin, including its TLS proxy and SPA routes.
import assert from 'node:assert/strict';

const origin = new URL(process.argv[2]);
if (
  origin.href !== origin.origin + '/' ||
  (origin.protocol !== 'https:' &&
    !(origin.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)))
) {
  throw new Error('Pass the HTTPS frontend origin or a loopback development origin');
}

async function request(path, status, accept = 'application/json') {
  const response = await fetch(new URL(path, origin), {
    headers: { accept },
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, status, path + ' returned ' + response.status);
  return response;
}

function privateResponse(response) {
  assert.match(response.headers.get('cache-control') ?? '', /\bno-store\b/i, response.url);
  assert.doesNotMatch(response.headers.get('x-vercel-cache') ?? '', /^(HIT|STALE)$/i, response.url);
}

assert.equal((await (await request('/api/v1/health/ready', 200)).json()).status, 'ready');
const profile = await request('/api/v1/me', 200);
privateResponse(profile);
assert.equal((await profile.json()).user, null);
const inbox = await request('/api/v1/me/conversations', 401);
privateResponse(inbox);
assert.ok((await inbox.json()).code);
const admin = await request('/admin', 302, 'text/html');
privateResponse(admin);
assert.equal(new URL(admin.headers.get('location'), origin).href, new URL('/profile', origin).href);
const unknown = await request('/api/v1/release-route-check', 404);
assert.ok((await unknown.json()).code);
for (const path of ['/profile', '/profile/messages/release-check', '/listings/new']) {
  const response = await request(path, 200, 'text/html');
  assert.match(response.headers.get('content-type') ?? '', /text\/html/);
  assert.match(await response.text(), /id=["']root["']/);
}
console.log(
  'OK: readiness, guest session, private conversations, admin, API 404 and React deep links.',
);
