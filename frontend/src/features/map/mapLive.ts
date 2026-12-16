import { mapOnlineWindow } from './mapPosition';
import { onChatChange } from '@/features/messaging/chatLive';
import { getJson, type ResponseBody } from '@/lib/api';

type Page = ResponseBody<'/api/v1/map/bikers'>;
type Rider = Page['items'][number];
type Change =
  | { id: string; kind: 'refresh' | 'remove' }
  | { id: string; kind: 'position'; lat: number; lng: number; seenAt: string };
const kyivDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' });

// The REST reader retains the viewer's personal messaging permissions. The socket only
// carries public coordinates or asks the reader to fetch a single changed rider.
export function followMap(
  query: string,
  render: (page: Page) => void,
  fail: (error: unknown) => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  const onlineOnly = new URLSearchParams(query).get('mode') !== 'all';
  const riders = new Map<string, Rider>();
  let page: Page | undefined;
  let clockOffset = 0;
  let day = '';
  let live = false;
  let busy = false;
  let full = true;
  const changes = new Map<string, Change>();
  let poll: number | undefined;
  let flush: number | undefined;
  let expiry: number | undefined;

  function publish() {
    if (!page || signal.aborted) return;
    clearTimeout(expiry);
    const now = Date.now() + clockOffset;
    const today = kyivDay.format(now);
    let next = Infinity;
    let removed = false;
    for (const [id, rider] of riders) {
      const seen = Date.parse(rider.seenAt);
      const onlineUntil = seen + mapOnlineWindow;
      const visibleUntil = onlineOnly ? onlineUntil : seen + 86400000;
      const sosUntil = rider.sos ? Date.parse(rider.sos.until) : 0;
      if (sosUntil <= now && (rider.sosOnly || visibleUntil <= now)) {
        riders.delete(id);
        removed = true;
        continue;
      }
      const sos = sosUntil > now ? rider.sos : null;
      const isOnline = onlineUntil > now;
      const kmToday = day === today ? rider.kmToday : 0;
      if (sos !== rider.sos || isOnline !== rider.isOnline || kmToday !== rider.kmToday)
        riders.set(id, { ...rider, sos, isOnline, kmToday });
      for (const deadline of [onlineUntil, visibleUntil, sosUntil])
        if (deadline > now) next = Math.min(next, deadline);
      // Kyiv midnight falls on a UTC hour boundary.
      if (kmToday) next = Math.min(next, now - (now % 3600000) + 3600000);
    }
    day = today;
    const items = [...riders.values()].sort(
      (a, b) =>
        (Date.parse(b.sos?.until ?? '') || 0) - (Date.parse(a.sos?.until ?? '') || 0) ||
        Date.parse(b.seenAt) - Date.parse(a.seenAt) ||
        a.id.localeCompare(b.id),
    );
    render({ ...page, items });
    if (Number.isFinite(next)) expiry = window.setTimeout(publish, Math.max(1, next - now + 1));
    if (removed && page.hasMore) scheduleFull();
  }

  function scheduleFull() {
    full = true;
    queue();
  }
  function queue() {
    if (signal.aborted || busy || flush !== undefined) return;
    flush = window.setTimeout(() => {
      flush = undefined;
      void drain();
    }, 40);
  }
  async function drain() {
    if (busy || signal.aborted) return;
    busy = true;
    clearTimeout(poll);
    const batch = [...changes.values()];
    changes.clear();
    const needsRead = batch.filter(
      (change) =>
        change.kind === 'refresh' || (change.kind === 'position' && !riders.has(change.id)),
    );
    const mayChangeLimit = needsRead.length || batch.some((change) => change.kind === 'remove');
    const snapshot = full || !page || (page.hasMore && mayChangeLimit) || needsRead.length > 20;
    full = false;
    let retry = false;
    try {
      if (snapshot) {
        const data = await getJson('/api/v1/map/bikers', signal, query);
        if (signal.aborted) return;
        // An older API can still serve the map during a rolling deployment.
        if (!data.asOf) {
          render(data);
          return;
        }
        page = data;
        clockOffset = Date.parse(data.asOf) - Date.now();
        day = kyivDay.format(Date.now() + clockOffset);
        riders.clear();
        for (const rider of data.items) riders.set(rider.id, rider);
      } else {
        for (const change of batch) {
          const rider = riders.get(change.id);
          if (change.kind === 'remove') riders.delete(change.id);
          else if (change.kind === 'position' && rider) {
            riders.set(change.id, {
              ...rider,
              lat: change.lat,
              lng: change.lng,
              seenAt: change.seenAt,
            });
          } else {
            const params = new URLSearchParams(query);
            params.set('riderId', change.id);
            const data = await getJson('/api/v1/map/bikers', signal, params.toString());
            if (signal.aborted) return;
            if (data.items[0]) riders.set(change.id, data.items[0]);
            else riders.delete(change.id);
          }
        }
        if (riders.size > 300) return scheduleFull();
      }
      publish();
    } catch (error) {
      if (!signal.aborted) fail(error);
      retry = true;
    } finally {
      busy = false;
      if (!signal.aborted) {
        if (retry) {
          full = true;
          poll = window.setTimeout(queue, 15000);
        } else if (full || changes.size) queue();
        else if (!live) poll = window.setTimeout(scheduleFull, 15000);
      }
    }
  }

  let socket: WebSocket | undefined;
  let reconnect: number | undefined;
  let watchdog: number | undefined;
  let backoff = 1000;
  function reconnectLater() {
    if (signal.aborted) return;
    reconnect = window.setTimeout(connect, backoff + Math.random() * 500);
    backoff = Math.min(60000, backoff * 2);
  }
  async function connect() {
    try {
      const { endpoint } = await getJson('/api/v1/map/live/config', signal);
      if (signal.aborted) return;
      const url = new URL(endpoint, location.href);
      url.search = query;
      if (url.protocol === 'https:') url.protocol = 'wss:';
      if (url.protocol === 'http:') url.protocol = 'ws:';
      const ws = new WebSocket(url);
      socket = ws;
      const arm = (ms: number) => {
        clearTimeout(watchdog);
        watchdog = window.setTimeout(() => ws.close(), ms);
      };
      arm(8000);
      ws.onmessage = ({ data }) => {
        if (signal.aborted) return;
        if (data === 'heartbeat') {
          if (live) arm(65000);
          return;
        }
        try {
          const event = JSON.parse(data);
          if (event.kind === 'ready') {
            live = true;
            backoff = 1000;
            arm(65000);
            scheduleFull(); // LISTEN first, snapshot second, including on reconnect.
          } else if (live && typeof event.id === 'string') {
            const previous = changes.get(event.id);
            // After a delete/republication, a position alone cannot reconstruct a marker.
            changes.set(
              event.id,
              event.kind === 'position' && previous && previous.kind !== 'position'
                ? { kind: 'refresh', id: event.id }
                : event,
            );
            queue();
          }
        } catch {
          ws.close();
        }
      };
      ws.onclose = () => {
        clearTimeout(watchdog);
        if (signal.aborted) return;
        if (live) {
          live = false;
          scheduleFull();
        }
        reconnectLater();
      };
    } catch {
      reconnectLater();
    }
  }

  // Show the map promptly even when the WebSocket server is unreachable.
  const unsubscribe = onChatChange('all', () => {
    // Existing direct chats can grant this viewer access to a closed inbox.
    for (const rider of riders.values()) {
      if (rider.contactsOnly && !changes.has(rider.id))
        changes.set(rider.id, { id: rider.id, kind: 'refresh' });
    }
    if (changes.size) queue();
  });
  poll = window.setTimeout(scheduleFull, 350);
  void connect();
  return () => {
    unsubscribe();
    controller.abort();
    clearTimeout(poll);
    clearTimeout(flush);
    clearTimeout(expiry);
    clearTimeout(reconnect);
    clearTimeout(watchdog);
    socket?.close();
  };
}
