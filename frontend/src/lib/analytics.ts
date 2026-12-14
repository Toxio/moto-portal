import type { operations } from '@/generated/api';

type Payload = operations['captureAnalyticsEvent']['requestBody']['content']['application/json'];
type Properties = Omit<Payload, 'event' | 'browser' | 'acquisition_source'>;
export type HomeBlockName = NonNullable<Properties['home_block']>;
type Section = NonNullable<Properties['section']>;
const key = 'lamoto.analytics.browser.v1';
let browser: string | undefined;
let source: Payload['acquisition_source'] | undefined;

function browserId() {
  if (browser) return browser;
  const fresh = crypto.randomUUID();
  try {
    const stored = localStorage.getItem(key);
    if (stored && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(stored))
      return (browser = stored);
    localStorage.setItem(key, fresh);
  } catch {
    /* Private browsing can restrict storage. */
  }
  return (browser = fresh);
}

function acquisitionSource(): Payload['acquisition_source'] {
  const utm = new URLSearchParams(location.search).get('utm_source')?.toLowerCase();
  const sources = ['google', 'telegram', 'viber', 'facebook', 'instagram', 'youtube'] as const;
  if (utm) return sources.find((item) => item === utm) ?? 'other';
  if (!document.referrer) return 'direct';
  const ref = new URL(document.referrer).hostname;
  if (ref === location.hostname) return 'internal';
  if (ref === 't.me' || ref.endsWith('.telegram.org')) return 'telegram';
  if (/^(www\.)?google\.(com|[a-z]{2}|com\.[a-z]{2}|co\.[a-z]{2})$/.test(ref)) return 'google';
  return (
    sources.find((item) => ref === item + '.com' || ref.endsWith('.' + item + '.com')) ?? 'referral'
  );
}

// iPadOS can request desktop pages and identify itself as a touch-capable Mac.
export function visitorPlatform(ua: string, touchPoints: number): Properties['platform'] {
  if (/iPad|iPhone|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Mobi|Tablet|IEMobile|Opera Mini/i.test(ua)) return 'other_mobile';
  if (/Windows|Macintosh|Linux|X11|CrOS/i.test(ua)) return 'desktop';
  return 'unknown';
}

export function track(event: Payload['event'], props: Properties = {}) {
  if (!import.meta.env.PROD || !['www.lamoto.com.ua', 'lamoto.com.ua'].includes(location.hostname))
    return;
  try {
    source ??= acquisitionSource();
    void fetch('/api/v1/analytics/events', {
      method: 'POST',
      credentials: event === 'account_active' ? 'same-origin' : 'omit',
      keepalive: true,
      referrerPolicy: 'origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event,
        ...props,
        platform: visitorPlatform(navigator.userAgent, navigator.maxTouchPoints),
        acquisition_source: source,
        browser: browserId(),
      } satisfies Payload),
    }).catch(() => {});
  } catch {
    /* Tracking must never interrupt a user action. */
  }
}

export function analyticsSection(
  path: string,
  search: string,
  signedIn: boolean,
): Section | undefined {
  const [, root, sub, extra] = path.split('/');
  const params = new URLSearchParams(search);
  if (!root) return 'home';
  switch (root) {
    case 'listings': {
      if (extra) return;
      if (sub === 'new') return 'publish';
      if (sub === 'compare') return 'compare';
      if (sub) return 'listing';
      const tab = params.get('tab');
      if (tab === 'gear') return 'gear';
      if (tab === 'parts' || (tab !== 'motorcycle' && params.has('part'))) return 'parts';
      return 'catalog';
    }
    case 'profile':
      if (!signedIn) return;
      if (sub === 'listings') return 'my_listings';
      if (sub === 'favorites' || sub === 'settings') return sub;
      if (sub === 'messages') {
        if (extra) return 'conversation';
        return params.get('room') === 'general' ? 'community_chat' : 'messages';
      }
      return;
    case 'forum':
      if (sub === 'moderation') return;
      if (extra) return 'forum_topic';
      return sub ? 'forum_category' : 'forum';
    case 'events':
      if (sub) return 'event_detail';
      return params.get('period') === 'past' ? 'past_events' : 'events';
    case 'journal':
      if (sub) return 'model_detail';
      return params.get('tab') === 'models' ? 'encyclopedia' : 'journal';
    case 'search':
      return sub === 'dialog' ? 'dialog_search' : 'search';
    case 'map':
    case 'models':
    case 'game':
    case 'status':
      return root;
  }
}

export function listingProperties(listing: {
  id: string;
  isPremium: boolean;
  type: 'motorcycle' | 'part' | 'gear';
  source?: string;
}): Properties {
  const known = ['manual', 'telegram', 'viber', 'rst', 'olx', 'autoria'] as const;
  return {
    listing_id: listing.id,
    listing_tier: listing.isPremium ? 'premium' : 'standard',
    listing_type: listing.type,
    listing_source: known.find((item) => item === (listing.source ?? 'manual')) ?? 'other',
  };
}
