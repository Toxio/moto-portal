import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { Server } from 'node:http';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';

async function checkAdminClient() {
  const { Router } = await import('adminjs');
  const page = createContext({
    setTimeout,
    clearTimeout,
    TextEncoder,
    TextDecoder,
    URL,
    URLSearchParams,
    location: new URL('https://example.test/admin'),
    AdminJS: { Components: {} },
  });
  page.window = page;
  page.self = page;

  // The AdminJS HTML loads these classic scripts into one window, in this order.
  for (const name of ['global', 'design-system', 'app', 'components']) {
    const path = `/frontend/assets/${name}.bundle.js`;
    const asset = Router.assets.find((entry) => entry.path === path);
    assert.ok(asset, `Missing AdminJS asset route: ${path}`);
    runInContext(await readFile(asset.src, 'utf8'), page, { filename: path, timeout: 5000 });
  }
  assert.equal(typeof page.React?.createElement, 'function');
  assert.equal(typeof page.ReactRouterDOM?.Navigate, 'function');
  assert.ok(page.AdminJSDesignSystem?.Button);
  assert.ok(page.AdminJS?.Application);
  assert.equal(typeof page.AdminJS?.UserComponents?.StaffHome, 'function');
  assert.equal(typeof page.AdminJS?.UserComponents?.EventPhotoLinks, 'function');
  assert.equal(typeof page.AdminJS?.UserComponents?.EventRejectionReason, 'function');
  assert.equal(typeof page.AdminJS?.UserComponents?.PlacePhoto, 'function');
  const categoryEditor = (type, category) =>
    page.AdminJS.UserComponents.ListingCategory({
      property: { path: 'category' },
      record: { params: { type, category } },
    });
  const selected = categoryEditor('motorcycle', 'retro');
  assert.equal(selected.props.property.reference, 'MotorcycleType');
  assert.equal(selected.props.property.type, 'reference');
  assert.equal(selected.props.record.params.category, 'retro');
  assert.equal(categoryEditor('part', 'parts'), null);
  assert.equal(categoryEditor('gear', 'gear'), null);
  assert.equal(categoryEditor('motorcycle', 'parts').props.record.params.category, null);
  const dictionaryValues = page.AdminJS.UserComponents.DictionaryValues;
  const property = {
    path: 'kinds',
    availableValues: [
      { value: 'helmet', label: 'Шлем' },
      { value: 'boots', label: 'Мотоботы' },
    ],
  };
  const renderValues = (params) => dictionaryValues({ property, record: { params } });
  assert.equal(renderValues({ 'kinds.0': 'helmet', 'kinds.1': 'boots' }), 'Шлем, Мотоботы');
  assert.equal(renderValues({ kinds: ['helmet'] }), 'Шлем');
  assert.equal(renderValues({ kinds: [] }), '—');
}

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
    await t.test('production AdminJS scripts initialize the staff dashboard', checkAdminClient);
  },
);
