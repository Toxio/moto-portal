import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { followMap } from '../src/features/map/mapLive';

const getJson = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ getJson }));
class Socket {
  static latest: Socket;
  onmessage?: (message: { data: string }) => void;
  onclose?: () => void;
  constructor() {
    Socket.latest = this;
  }
  event(event: object) {
    this.onmessage?.({ data: JSON.stringify(event) });
  }
  close() {
    this.onclose?.();
  }
}
let stop: (() => void) | undefined;
const query = 'mode=online&riderId=r1';
const readCount = () => getJson.mock.calls.filter(([path]) => path.endsWith('/bikers')).length;
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const rider = () => ({
  id: 'r1',
  lat: 50,
  lng: 30,
  seenAt: new Date().toISOString(),
  sos: null,
  isOnline: true,
  kmToday: 0,
  sosOnly: false,
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { href: 'https://example.test/map' });
  vi.stubGlobal('WebSocket', Socket);
});
afterEach(() => {
  stop?.();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function start(items: ReturnType<typeof rider>[]) {
  getJson.mockImplementation(async (path: string) =>
    path.endsWith('/config')
      ? { endpoint: '/api/v1/map/live' }
      : { items, hasMore: false, asOf: new Date().toISOString() },
  );
  const render = vi.fn();
  stop = followMap(query, render, (error) => {
    throw error;
  });
  return render;
}
it('reads an empty connected map once, then polls on loss and resynchronizes on reconnect', async () => {
  start([]);
  await tick(1);
  Socket.latest.event({ kind: 'ready' });
  for (let i = 0; i < 60; i++) {
    await tick(60000);
    Socket.latest.onmessage?.({ data: 'heartbeat' });
  }
  expect(readCount()).toBe(1);
  Socket.latest.close();
  await tick(15100);
  expect(readCount()).toBe(3);
  Socket.latest.event({ kind: 'ready' });
  await tick(16000);
  expect(readCount()).toBe(4);
  stop?.();
  await tick(120000);
  expect(readCount()).toBe(4);
});
it('moves a marker and expires it without reading the database again', async () => {
  const render = start([rider()]);
  await tick(1);
  Socket.latest.event({ kind: 'ready' });
  await tick(60000);
  Socket.latest.onmessage?.({ data: 'heartbeat' });
  Socket.latest.event({
    kind: 'position',
    id: 'r1',
    lat: 49,
    lng: 31,
    seenAt: new Date().toISOString(),
  });
  await tick(41);
  expect(render.mock.lastCall?.[0].items[0]).toMatchObject({ lat: 49, lng: 31 });
  for (let minute = 0; minute < 3; minute++) {
    await tick(60000);
    Socket.latest.onmessage?.({ data: 'heartbeat' });
    expect(render.mock.lastCall?.[0].items).toHaveLength(1);
  }
  await tick(60000);
  expect(render.mock.lastCall?.[0].items).toEqual([]);
  expect(readCount()).toBe(1);
});

it('publishes 20 stationary confirmations or 40 changed positions in one hour', async () => {
  const { shouldPublish, positionInterval } = await import('../src/features/map/mapPosition');
  const point = { lat: 50.45, lng: 30.52 };
  let last = { ...point, at: 0 };
  let confirmations = 0;
  let moves = 0;
  let moving = last;
  for (let at = positionInterval; at <= 3600000; at += positionInterval) {
    const moved = { ...point, lng: moving.lng + 0.01 };
    if (shouldPublish(moving, moved, at)) {
      moves++;
      moving = { ...moved, at };
    }
    if (shouldPublish(last, point, at)) {
      expect(at - last.at).toBe(180000);
      confirmations++;
      last = { ...point, at };
    }
  }
  expect(moves).toBe(40);
  expect(confirmations).toBe(20);
  expect(shouldPublish(last, { ...point, lng: 30.53 }, last.at + positionInterval)).toBe(true);
});
