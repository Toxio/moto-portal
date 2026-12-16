import { afterAll, expect, test, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { databaseUrl, readConfig } from '../src/config.js';

const check = vi.fn<() => Promise<void>>();
const app = await buildApp({ logger: false, checkDatabase: check });
afterAll(() => app.close());

test('database outages affect readiness, not liveness; the API recovers without restarting', async () => {
  check.mockRejectedValueOnce(new Error('private connection details')).mockResolvedValue(undefined);
  expect((await app.inject('/api/v1/health/live')).json()).toEqual({ status: 'ok' });
  expect(check).not.toHaveBeenCalled();
  const result = await app.inject('/api/v1/health/ready');
  expect(result.statusCode).toBe(503);
  expect(result.json()).toEqual({
    code: 'DATABASE_UNAVAILABLE',
    message: 'Database is unavailable',
    requestId: expect.any(String),
  });
  expect((await app.inject('/api/v1/health/ready')).json()).toEqual({ status: 'ready' });
});

test('rejects missing database settings and invalid ports at startup', () => {
  expect(() => databaseUrl('https://example.com/db')).toThrow('DATABASE_URL');
  expect(() => readConfig({})).toThrow('DATABASE_URL');
  const direct = 'postgresql://localhost/direct';
  const pooled = 'postgresql://localhost/pooled';
  expect(readConfig({ VERCEL: '1', DATABASE_URL: direct, DATABASE_URL_POOLED: pooled }).databaseUrl).toBe(pooled);
  expect(readConfig({ VERCEL: '1', DATABASE_URL: direct }).databaseUrl).toBe(direct);

  expect(() => readConfig({ PORT: '3.5' })).toThrow('PORT');
});

test.skipIf(!process.env.TEST_DATABASE_URL)(
  'readiness reaches a migrated PostgreSQL database',
  async () => {
    const { connectDatabase } = await import('../src/database.js');
    const db = connectDatabase(databaseUrl(process.env.TEST_DATABASE_URL));
    const service = await buildApp({ logger: false, checkDatabase: db.check });
    try {
      const response = await service.inject('/api/v1/health/ready');
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ status: 'ready' });
    } finally {
      await service.close();
      await db.prisma.$disconnect();
    }
  },
);
