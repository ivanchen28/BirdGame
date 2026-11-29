import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

type HandItem = { key: string; baseWidth: number; render: (height: number) => ReactNode };

/**
 * The hand as a plain row of cards (hover a card to see it large in the side panel).
 * Cards sit side by side, and overlap only when the row would be wider than the space.
 */
export function HandRow({ items, cardHeight, gap = 8 }: { items: HandItem[]; cardHeight: number; gap?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const total = items.reduce((t, i) => t + i.baseWidth, 0);
  const spacing =
    items.length <= 1 || !width || total + gap * (items.length - 1) <= width ? gap : -(total - width) / (items.length - 1);

  return (
    <div ref={ref} className="flex items-end w-full" style={{ height: cardHeight }}>
      {items.map((item, i) => (
        <div
          key={item.key}
          className="relative shrink-0 hover:z-10 transition-transform hover:-translate-y-1"
          style={{ width: item.baseWidth, height: cardHeight, marginLeft: i === 0 ? 0 : spacing }}
        >
          {item.render(cardHeight)}
        </div>
      ))}
    </div>
  );
}
