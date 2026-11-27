import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Server } from 'node:http';
import test from 'node:test';

test(
  'Vercel can load the entrypoint and serve its first request',
  { timeout: 30_000 },
  async (t) => {
    process.env.NODE_ENV = 'production';
    process.env.DEV_DRAFT_OWNER = '';
    process.env.DATABASE_URL = 'postgresql://127.0.0.1:1/liveness_check';

    // Vercel captures the server during import and opens its own port afterwards.
    const captured = Promise.withResolvers();
    t.mock.method(
      Server.prototype,
      'listen',
      function () {
        captured.resolve(this);
        return this;
      },
      { times: 1 },
    );

    const [, server] = await Promise.all([import('../app.mjs'), captured.promise]);
    const listening = once(server, 'listening');
    server.listen(0, '127.0.0.1');
    await listening;
    t.after(() => new Promise((resolve) => server.close(resolve)));

    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/health/live`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  },
);
