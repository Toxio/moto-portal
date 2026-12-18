import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { listingProperties, track } from '@/lib/analytics';

type Props = {
  listing: Parameters<typeof listingProperties>[0];
  placement: 'catalog' | 'home' | 'search';
  children: ReactNode;
};

export function ListingCardExposure({ listing, placement, children }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const seen = useRef('');
  const key = placement + '/' + listing.id + '/' + listing.isPremium;

  useEffect(() => {
    if (!element.current || seen.current === key || typeof IntersectionObserver === 'undefined')
      return;
    let visible = false;
    function record() {
      if (!visible || document.visibilityState !== 'visible' || seen.current === key) return;
      seen.current = key;
      track(listing.isPremium ? 'premium_card_impression' : 'standard_card_impression', {
        ...listingProperties(listing),
        placement,
      });
      observer.disconnect();
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
        record();
      },
      { threshold: 0.5 },
    );
    observer.observe(element.current);
    document.addEventListener('visibilitychange', record);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', record);
    };
  }, [key, listing, placement]);

  function open(event: MouseEvent) {
    if (!(event.target instanceof Element) || (event.type === 'auxclick' && event.button !== 1))
      return;
    const link = event.target.closest('a');
    if (link?.pathname !== '/listings/' + listing.id) return;
    const props = { ...listingProperties(listing), placement };
    if (seen.current !== key) {
      seen.current = key;
      track(listing.isPremium ? 'premium_card_impression' : 'standard_card_impression', props);
    }
    track('listing_card_opened', props);
  }

  return (
    <div ref={element} onClickCapture={open} onAuxClickCapture={open}>
      {children}
    </div>
  );
}
