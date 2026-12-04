import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  defaultRangeExtractor,
  useWindowVirtualizer,
  type Range,
  type VirtualItem,
} from '@tanstack/react-virtual';
import { useLocation } from 'react-router-dom';
import type { ResponseBody } from '@/lib/api';
import { ListingCard } from './ListingCard';

export type CatalogItem = ResponseBody<'/api/v1/listings'>['items'][number];
export type CatalogAnchor = {
  index: number;
  top: number;
  width: number;
  measurements: VirtualItem[];
};

type Props = {
  items: CatalogItem[];
  total: number;
  anchor?: CatalogAnchor;
  onOpen: (anchor: CatalogAnchor) => void;
};

export function CatalogGrid({ items, total, anchor, onOpen }: Props) {
  const { search } = useLocation();
  const grid = useRef<HTMLDivElement>(null);
  const pendingAnchor = useRef(anchor);
  const restoreFrame = useRef<() => void>();
  useLayoutEffect(() => () => restoreFrame.current?.(), []);
  const [focused, setFocused] = useState<number | undefined>(anchor?.index);
  const [layout, setLayout] = useState({ width: 0, top: 0, columns: 1, gap: 24 });

  useLayoutEffect(() => {
    const element = grid.current!;
    function measure() {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const columns = Number(style.getPropertyValue('--catalog-columns'));
      const top = rect.top + window.scrollY;
      const gap = parseFloat(style.columnGap);
      setLayout((old) =>
        old.width === rect.width &&
        Math.abs(old.top - top) < 0.5 &&
        old.columns === columns &&
        old.gap === gap
          ? old
          : { width: rect.width, top, columns, gap },
      );
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    // Filters and the collapsible 3D viewer can move the grid without changing its width.
    observer.observe(element.parentElement!);
    return () => observer.disconnect();
  }, []);

  const { columns, width, gap, top } = layout;
  const rangeExtractor = useCallback(
    (range: Range) => {
      const indexes = defaultRangeExtractor(range);
      const row = focused === undefined ? undefined : Math.floor(focused / columns);
      if (row !== undefined && !indexes.includes(row))
        return [...indexes, row].sort((a, b) => a - b);
      return indexes;
    },
    [columns, focused],
  );

  const rows = useWindowVirtualizer({
    count: Math.ceil(items.length / columns),
    enabled: width > 0,
    getItemKey: useCallback((row: number) => items[row * columns].id, [items, columns]),
    estimateSize: () => ((width - gap * (columns - 1)) / columns) * 0.75 + 115,
    initialMeasurementsCache: anchor?.width === width ? anchor.measurements : undefined,
    scrollMargin: top,
    overscan: 3,
    gap,
    rangeExtractor,
  });

  const previousWidth = useRef(width);
  useLayoutEffect(() => {
    if (previousWidth.current && previousWidth.current !== width) rows.measure();
    previousWidth.current = width;
  }, [rows, width]);
  useLayoutEffect(() => {
    const target = pendingAnchor.current;
    if (!width || !target) return;
    const link = grid.current?.querySelector<HTMLAnchorElement>(`[data-card="${target.index}"] a`);
    if (!link) return;
    pendingAnchor.current = undefined;
    const align = () => {
      const delta = link.getBoundingClientRect().top - target.top;
      if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: 'instant' });
    };
    align();
    // Row measurements and native history restoration settle after the initial layout.
    let frame = requestAnimationFrame(() => {
      align();
      frame = requestAnimationFrame(align);
    });
    restoreFrame.current = () => cancelAnimationFrame(frame);
    link.focus({ preventScroll: true });
  });

  return (
    <div
      ref={grid}
      role="list"
      className="relative mt-8 gap-6 [--catalog-columns:1] sm:[--catalog-columns:2] lg:[--catalog-columns:3] [&_.animate-fade-in]:animate-none [&_a]:block"
      style={{ height: rows.getTotalSize() }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(undefined);
      }}
    >
      {rows.getVirtualItems().map((row) => (
        <div
          key={row.key}
          role="presentation"
          data-index={row.index}
          ref={rows.measureElement}
          className="absolute inset-x-0 top-0 grid grid-cols-[repeat(var(--catalog-columns),minmax(0,1fr))] gap-6"
          style={{ transform: `translateY(${row.start - top}px)` }}
        >
          {items.slice(row.index * columns, (row.index + 1) * columns).map((listing, column) => {
            const index = row.index * columns + column;
            return (
              <div
                key={listing.id}
                role="listitem"
                aria-posinset={index + 1}
                aria-setsize={total}
                data-card={index}
                onFocus={() => setFocused(index)}
                onClickCapture={(event) => {
                  const link = (event.target as Element).closest('a');
                  if (link && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
                    onOpen({
                      index,
                      top: link.getBoundingClientRect().top,
                      width,
                      measurements: rows.takeSnapshot(),
                    });
                }}
              >
                <ListingCard listing={listing} catalogSearch={search} />
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
