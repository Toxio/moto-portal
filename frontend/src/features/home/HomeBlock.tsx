import { useEffect, useRef, type ComponentPropsWithoutRef } from 'react';
import { track, type HomeBlockName } from '@/lib/analytics';

export function HomeBlock({
  block,
  children,
  ...attributes
}: ComponentPropsWithoutRef<'section'> & { block: HomeBlockName }) {
  const element = useRef<HTMLElement>(null);
  const seen = useRef(false);
  useEffect(() => {
    if (!element.current || seen.current || typeof IntersectionObserver === 'undefined') return;
    let inView = false;
    function recordVisible() {
      if (seen.current || !inView || document.visibilityState !== 'visible') return;
      seen.current = true;
      track('home_block_viewed', { home_block: block });
      observer.disconnect();
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting && entry.intersectionRatio >= 0.1;
        recordVisible();
      },
      { threshold: 0.1 },
    );
    observer.observe(element.current);
    document.addEventListener('visibilitychange', recordVisible);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', recordVisible);
    };
  }, [block]);
  return (
    <section
      {...attributes}
      ref={element}
      onClickCapture={(event) => {
        if (
          event.target instanceof Element &&
          event.target.closest('a[href],button,[role="button"]')
        )
          track('home_block_clicked', { home_block: block });
      }}
    >
      {children}
    </section>
  );
}
