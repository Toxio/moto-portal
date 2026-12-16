import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { WebSocket } from 'ws';
import { DraftError } from './drafts/access.js';
import { mapRegions } from './auth/profile.js';

export const mapOnlineWindow = 4 * 60_000;

export const mapViewProperties = {
  region: { type: 'string', enum: mapRegions },
  riderId: { type: 'string', minLength: 1, maxLength: 200 },
  mode: { type: 'string', enum: ['online', 'all'] },
  west: { type: 'number', minimum: -180, maximum: 180 },
  east: { type: 'number', minimum: -180, maximum: 180 },
  north: { type: 'number', minimum: -90, maximum: 90 },
  south: { type: 'number', minimum: -90, maximum: 90 },
};
export type MapView = {
  riderId?: string;
  region?: string;
  mode?: 'online' | 'all';
  west?: number;
  east?: number;
  north?: number;
  south?: number;
};

export function checkBounds({ west, east, north, south }: MapView) {
  const count = [west, east, north, south].filter((v) => v !== undefined).length;
  if (count && (count !== 4 || west! > east! || south! > north!))
    throw new DraftError(400, 'INVALID_BOUNDS', 'Некорректная область карты.');
}

type Point = {
  region: string;
  lat: number;
  lng: number;
  seenAt: string;
  sosOnly: boolean;
  sosUntil: string | null;
};
type Change = { id: string; before?: Point; after?: Point; positionOnly?: boolean };

function matches(view: MapView, point: Point | undefined) {
  if (!point || (view.region && view.region !== point.region)) return false;
  if (
    view.west !== undefined &&
    (point.lng < view.west ||
      point.lng > view.east! ||
      point.lat < view.south! ||
      point.lat > view.north!)
  )
    return false;
  const age = Date.now() - Date.parse(point.seenAt);
  return (
    (point.sosUntil && Date.parse(point.sosUntil) > Date.now()) ||
    (!point.sosOnly && age < (view.mode === 'all' ? 86400000 : mapOnlineWindow))
  );
}

export function mapLivePeers() {
  const sockets = new Map<WebSocket, MapView>();
  return {
    sockets,
    notify(change: Change) {
      for (const [socket, view] of sockets) {
        if (socket.readyState !== socket.OPEN || (view.riderId && view.riderId !== change.id))
          continue;
        const { after, before, id } = change;
        const visible = matches(view, after);
        if (!visible && !matches(view, before)) continue;
        if (socket.bufferedAmount > 128 * 1024) {
          socket.terminate();
          continue;
        }
        if (!visible) socket.send(JSON.stringify({ kind: 'remove', id }));
        else if (after && change.positionOnly)
          socket.send(
            JSON.stringify({
              kind: 'position',
              id,
              lat: after.lat,
              lng: after.lng,
              seenAt: after.seenAt,
            }),
          );
        else socket.send(JSON.stringify({ kind: 'refresh', id }));
      }
    },
  };
}

export function registerMapLive(
  app: FastifyInstance,
  peers: ReturnType<typeof mapLivePeers>,
  checkOrigin: (request: FastifyRequest) => Promise<void>,
  listen: () => Promise<void>,
  release: () => void,
) {
  const path = '/api/v1/map/live';
  app.get(
    path + '/config',
    {
      schema: {
        operationId: 'getMapLiveConfig',
        response: {
          200: {
            type: 'object',
            required: ['endpoint'],
            properties: { endpoint: { type: 'string' } },
          },
        },
      },
    },
    async () => ({ endpoint: (process.env.CHAT_WS_ORIGIN || '') + path }),
  );
  app.get<{ Querystring: MapView }>(
    path,
    {
      websocket: true,
      preValidation: checkOrigin,
      schema: {
        hide: true,
        querystring: { type: 'object', additionalProperties: false, properties: mapViewProperties },
      },
      preHandler: async (req) => checkBounds(req.query),
    },
    (socket, req) => {
      peers.sockets.set(socket, req.query);
      let alive = true;
      const heartbeat = setInterval(() => {
        if (!alive) return socket.terminate();
        alive = false;
        socket.ping();
        socket.send('heartbeat');
      }, 25000).unref();
      socket.on('pong', () => {
        alive = true;
      });
      socket.on('message', () => socket.terminate());
      socket.on('close', () => {
        clearInterval(heartbeat);
        peers.sockets.delete(socket);
        release();
      });
      void listen()
        .then(() => {
          if (socket.readyState === socket.OPEN) socket.send(JSON.stringify({ kind: 'ready' }));
        })
        .catch(() => socket.terminate());
    },
  );
}
