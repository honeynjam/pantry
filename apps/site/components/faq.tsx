"use client";

import Link from "next/link";
import { Accordion } from "@base-ui/react/accordion";
import { Plus } from "lucide-react";
import type { Question } from "@/lib/content";

/** Questions that open in place. Closed answers stay in the page, so find-in-page opens them. */
export function Faq({ items }: { items: Question[] }) {
  return (
    <Accordion.Root multiple hiddenUntilFound className="border-border border-t">
      {items.map((item) => (
        <Accordion.Item key={item.question} className="border-border border-b">
          <Accordion.Header className="text-body m-0 tracking-normal">
            <Accordion.Trigger className="group hover:text-link flex w-full cursor-pointer items-center justify-between gap-6 py-4 text-left font-medium transition-colors duration-(--duration-instant)">
              {item.question}
              <Plus
                aria-hidden
                className="text-muted-foreground size-4 shrink-0 transition-transform duration-(--duration-standard) ease-(--ease-out) group-data-panel-open:rotate-45 motion-reduce:transition-none"
              />
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Panel className="h-(--accordion-panel-height) overflow-hidden transition-[height] duration-(--duration-standard) ease-(--ease-out) data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
            <div className="text-text-secondary max-w-prose pb-5 text-pretty">
              <p>{item.answer}</p>
              {item.link && (
                <Link
                  href={item.link.href}
                  className="text-link mt-2 inline-block underline-offset-4 hover:underline"
                >
                  {item.link.label}
                </Link>
              )}
            </div>
          </Accordion.Panel>
        </Accordion.Item>
      ))}
    </Accordion.Root>
  );
}
