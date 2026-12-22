"use client";

import * as React from "react";
import { cn } from "@pantry/ui/lib/utils";
import { motion, spring, useMotionTransition } from "@pantry/ui/lib/motion";
import type { TocItem } from "@/lib/docs/markdown";

/** A heading counts as current once it has passed this far below the top bar. */
const READING_LINE = 120;

/** "On this page": the h2s and h3s, with a fill that follows what you're reading. */
export function Toc({ items }: { items: TocItem[] }) {
  const active = useCurrentHeading(items);
  const transition = useMotionTransition(spring.morph);
  const list = React.useRef<HTMLUListElement>(null);

  // A long outline scrolls on its own: keep the current heading in it visible.
  React.useEffect(() => {
    const frame = list.current?.closest<HTMLElement>("[data-toc-scroll]");
    const link = list.current?.querySelector<HTMLElement>("[aria-current]");
    if (!frame || !link) return;
    const box = frame.getBoundingClientRect();
    const rect = link.getBoundingClientRect();
    if (rect.top < box.top + 48) frame.scrollTop -= box.top + 48 - rect.top;
    else if (rect.bottom > box.bottom - 48) frame.scrollTop += rect.bottom - box.bottom + 48;
  }, [active]);

  if (items.length < 2) return null;
  return (
    <nav aria-label="On this page">
      <p className="text-muted-foreground px-2 pb-2 text-xs">On this page</p>
      <ul ref={list} className="flex flex-col gap-px">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              aria-current={item.id === active ? "location" : undefined}
              className={cn(
                "relative block rounded-xs py-1.25 pr-2 text-sm transition-colors duration-(--duration-instant) [--focus-outline-offset:-2px]",
                item.depth === 2 ? "pl-2" : "pl-5",
                item.id === active
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {item.id === active && (
                <motion.span
                  layoutId="toc-active"
                  transition={transition}
                  aria-hidden
                  className="bg-gray-4 absolute inset-0 rounded-xs"
                />
              )}
              <span className="relative wrap-anywhere">{item.text}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function useCurrentHeading(items: TocItem[]): string | undefined {
  const [current, setCurrent] = React.useState(items[0]?.id);
  React.useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const root = document.documentElement;
      // At the very end the last headings can't reach the reading line, so take the last one.
      if (root.scrollTop > 0 && root.scrollTop + root.clientHeight >= root.scrollHeight - 2) {
        setCurrent(items.at(-1)?.id);
        return;
      }
      let found = items[0]?.id;
      for (const item of items) {
        const heading = document.getElementById(item.id);
        if (!heading || heading.getBoundingClientRect().top > READING_LINE) break;
        found = item.id;
      }
      setCurrent(found);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [items]);
  return current;
}
