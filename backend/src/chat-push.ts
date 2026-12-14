import type { PrismaClient } from '@prisma/client';
import type { FastifyBaseLogger } from 'fastify';
import { generateRequestDetails } from 'web-push';
import { unreadMessages } from './chat-unread.js';
import { isPushEndpoint, readPushConfig } from './push-subscriptions.js';

type ChatNotification = { recipientId: string; chatId: string; messageId: string };
type Destination = {
  sessionId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  unreadCount: number;
  snapshotAt: number;
};

// Run after commit. Keep the work inside the request lifetime on serverless hosts.
export async function notifyChatRecipient(
  db: PrismaClient,
  notification: ChatNotification,
  log: FastifyBaseLogger,
) {
  try {
    const config = readPushConfig();
    if (!config) return;
    const { recipientId, messageId } = notification;
    const destinations = await db.$queryRaw<Destination[]>`
      WITH devices AS MATERIALIZED (
        SELECT p."sessionId", p.endpoint, p.p256dh, p.auth FROM push_subscriptions p
        JOIN sessions s ON s.id = p."sessionId"
        WHERE s."userId" = ${recipientId} AND s."expiresAt" > statement_timestamp()
      ), badge AS (
        SELECT count(*)::int AS "unreadCount" ${unreadMessages(recipientId)}
        AND EXISTS (SELECT 1 FROM devices)
        HAVING bool_or(m.id = ${messageId})
      )
      SELECT devices.*, badge."unreadCount",
             floor(extract(epoch FROM statement_timestamp()) * 1000)::float8 AS "snapshotAt"
      FROM devices CROSS JOIN badge`;
    await Promise.all(
      destinations.map(async ({ endpoint, sessionId, p256dh, auth, unreadCount, snapshotAt }) => {
        if (!isPushEndpoint(endpoint)) return;
        try {
          const payload = JSON.stringify({
            type: 'chat-message',
            ...notification,
            unreadCount,
            snapshotAt,
          });
          const request = generateRequestDetails({ endpoint, keys: { p256dh, auth } }, payload, {
            vapidDetails: config,
            TTL: 3600,
            urgency: 'high',
          });
          const response = await fetch(endpoint, {
            method: request.method,
            headers: request.headers,
            body: request.body && new Uint8Array(request.body),
            redirect: 'error',
            signal: AbortSignal.timeout(3000),
          });
          await response.body?.cancel();
          if (response.status === 404 || response.status === 410) {
            // A new login can replace the subscription while the provider responds.
            await db.pushSubscription.deleteMany({ where: { sessionId, endpoint, p256dh, auth } });
          } else if (!response.ok) {
            log.warn({ status: response.status }, 'Push service did not accept chat notification');
          }
        } catch {
          // Never log a private endpoint, payload, encryption keys or a provider response body.
          log.warn('Chat push delivery failed');
        }
      }),
    );
  } catch {
    // The message is already durable. Push failures must not change its API result.
    log.warn('Could not dispatch chat notifications');
  }
}
