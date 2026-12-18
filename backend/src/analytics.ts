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
    'premium_card_impression',
    'standard_card_impression',
    'listing_card_opened',
    'search_completed',
    'seller_contacted',
    'listing_draft_started',
    'listing_description_saved',
    'listing_photo_added',
    'listing_published',
    'forum_topic_viewed',
    'forum_topic_created',
    'forum_reply_sent',
    'home_block_viewed',
    'home_block_clicked',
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
    'parts',
    'gear',
    'dialog_search',
    'game',
    'forum_category',
    'forum_topic',
    'event_detail',
    'past_events',
    'encyclopedia',
    'model_detail',
    'my_listings',
    'favorites',
    'settings',
    'messages',
    'conversation',
    'community_chat',
    'status',
  ),
  platform: enumeration('desktop', 'ios', 'android', 'other_mobile', 'unknown'),
  home_block: enumeration('hero', 'categories', 'premium', 'events', 'game', 'map', 'journal'),
  listing_id: { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,80}$' },
  draft_id: { type: 'string', format: 'uuid' },
  placement: enumeration('home', 'catalog', 'search'),
  listing_tier: enumeration('premium', 'standard'),
  search_area: enumeration('motorcycle', 'part', 'gear', 'portal', 'dialog'),
  search_outcome: enumeration('empty', 'found'),
  channel: enumeration('phone', 'telegram', 'viber', 'email', 'chat'),
  listing_source: enumeration('manual', 'telegram', 'viber', 'rst', 'olx', 'autoria', 'other'),
  listing_type: enumeration('motorcycle', 'part', 'gear'),
};

type EventBody = {
  browser: string;
  event: string;
  acquisition_source: string;
  section?: string;
  platform?: string;
  home_block?: string;
  listing_id?: string;
  draft_id?: string;
  placement?: string;
  listing_tier?: string;
  search_area?: string;
  search_outcome?: string;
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
        home_block: request.body.home_block,
        platform: request.body.platform,
        device_type:
          request.body.platform &&
          (['ios', 'android', 'other_mobile'].includes(request.body.platform)
            ? 'mobile'
            : request.body.platform),
        channel,
        listing_type,
        listing_source,
        listing_id:
          request.body.listing_id &&
          createHash('sha256')
            .update('listing/' + request.body.listing_id)
            .digest('hex'),
        draft_id:
          request.body.draft_id &&
          createHash('sha256')
            .update('draft/' + request.body.draft_id)
            .digest('hex'),
        listing_tier: request.body.listing_tier,
        placement: request.body.placement,
        search_area: request.body.search_area,
        search_outcome: request.body.search_outcome,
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
        // Only fixed route templates enter PostHog, including on pages with query parameters.
        const paths: Record<string, string> = {
          home: '/',
          catalog: '/listings',
          listing: '/listings/:id',
          publish: '/listings/new',
          compare: '/listings/compare',
          parts: '/listings',
          gear: '/listings',
          dialog_search: '/search/dialog',
          forum_category: '/forum/:category',
          forum_topic: '/forum/:category/:topic',
          event_detail: '/events/:id',
          past_events: '/events',
          encyclopedia: '/journal',
          model_detail: '/journal/:id',
          my_listings: '/profile/listings',
          favorites: '/profile/favorites',
          settings: '/profile/settings',
          messages: '/profile/messages',
          conversation: '/profile/messages/:id',
          community_chat: '/profile/messages',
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
