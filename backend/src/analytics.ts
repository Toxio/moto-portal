import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { getSession } from './auth/session.js';

const enumeration = <T extends string>(...values: T[]) =>
  ({ type: 'string', enum: values }) as const;
const properties = {
  browser: { type: 'string', format: 'uuid' },
  event: enumeration(
    '$pageview',
    'account_active',
    'listing_viewed',
    'seller_contacted',
    'listing_draft_started',
    'listing_description_saved',
    'listing_photo_added',
    'listing_published',
    'forum_topic_viewed',
    'forum_topic_created',
    'forum_reply_sent',
  ),
  acquisition_source: enumeration(
    'direct',
    'internal',
    'google',
    'telegram',
    'viber',
    'facebook',
    'instagram',
    'youtube',
    'referral',
    'other',
  ),
  section: enumeration(
    'home',
    'catalog',
    'listing',
    'publish',
    'compare',
    'forum',
    'map',
    'models',
    'events',
    'journal',
    'search',
  ),
  channel: enumeration('phone', 'telegram', 'viber', 'email', 'chat'),
  listing_source: enumeration('manual', 'telegram', 'viber', 'rst', 'olx', 'autoria', 'other'),
  listing_type: enumeration('motorcycle', 'part', 'gear'),
};

type EventBody = {
  browser: string;
  event: string;
  acquisition_source: string;
  section?: string;
  channel?: string;
  listing_source?: string;
  listing_type?: string;
};

export function registerAnalytics(app: FastifyInstance, db: PrismaClient, siteOrigin: string) {
  const token =
    process.env.POSTHOG_PROJECT_TOKEN ??
    (process.env.VERCEL_ENV === 'production'
      ? 'phc_qzkardTftc3RWZjwgQ8LvsSAQAR8mGNyq89KbLgp4MrX'
      : '');
  app.post<{ Body: EventBody }>(
    '/api/v1/analytics/events',
    {
      bodyLimit: 1024,
      schema: {
        operationId: 'captureAnalyticsEvent',
        body: {
          type: 'object',
          additionalProperties: false,
          properties,
          required: ['browser', 'event', 'acquisition_source'],
        },
      },
    },
    async (request, reply) => {
      reply.header('cache-control', 'no-store');
      if (
        request.headers.origin !== siteOrigin ||
        request.headers['sec-fetch-site'] === 'cross-site'
      )
        return reply.code(403).send();
      if (!token) return reply.code(204).send();
      const { browser, event, acquisition_source, section, channel, listing_type, listing_source } =
        request.body;
      const props: Record<string, unknown> = {
        distinct_id: browser,
        $process_person_profile: false,
        $geoip_disable: true,
        acquisition_source,
        section,
        channel,
        listing_type,
        listing_source,
      };
      if (event === 'account_active') {
        const session = await getSession(db, request);
        if (!session) return reply.code(204).send();
        // One identity per account across devices, kept separate from browser traffic.
        props.distinct_id =
          'account-' +
          createHash('sha256')
            .update('lamoto/analytics/' + session.userId)
            .digest('hex');
      }
      if (event === '$pageview' && section) {
        // Only public route templates enter PostHog, including on pages with query parameters.
        const paths: Record<string, string> = {
          home: '/',
          catalog: '/listings',
          listing: '/listings/:id',
          publish: '/listings/new',
          compare: '/listings/compare',
        };
        props.$pathname = paths[section] ?? '/' + section;
        props.$host = new URL(siteOrigin).host;
        props.$current_url = siteOrigin + props.$pathname;
      }
      try {
        const result = await fetch('https://eu.i.posthog.com/capture/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ api_key: token, event, properties: props }),
          signal: AbortSignal.timeout(3500),
        });
        if (result.ok) return reply.code(204).send();
      } catch {
        /* Analytics failures are independent of the action being measured. */
      }
      return reply.code(502).send();
    },
  );
}
