"use client";

import { useEffect, useRef } from "react";
import type { HeldQueries } from "../lib/held-queries";
import { screenAt } from "../navigation";
import { useHeldQueries } from "../providers";
import type { WorkspaceData } from "./app-shell";

/** How long the pointer or the row cursor has to rest on something. Shorter, and crossing a list fetches all of it. */
const REST_MS = 80;

/** Where a click (or Enter) here leads: the link itself, or the one in a board card that has the focus. */
function linkAt(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const link =
    target.closest("a[href]") ??
    (target.matches("[data-issue-id]") ? target.querySelector("a[href]") : null);
  return link?.getAttribute("href") ?? null;
}

/** Asks for what the page behind a link shows, if it's one that waits for something. */
export function fetchAhead(
  held: Pick<HeldQueries, "nextIssues" | "nextPages">,
  spaces: Pick<WorkspaceData["spaces"][number], "_id" | "key">[],
  href: string,
) {
  const at = screenAt(href);
  if (at?.screen === "issue") held.nextIssues.fetch("issue", { key: at.issueKey });
  else if (at?.screen === "needs-you") held.nextPages.fetch("waiting", {});
  else if (at?.screen === "list" || at?.screen === "board") {
    const space = spaces.find((row) => row.key === at.spaceKey);
    if (space) held.nextPages.fetch("list", { spaceId: space._id, includeDone: false });
  }
}

/** Calls back with a link's address when it looks like it's next. Returns what stops it. */
export function watchForNext(page: Document, onNext: (href: string) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let restingOn: string | null = null;
  const rest = (event: Event) => {
    const href = linkAt(event.target);
    if (href === restingOn) return;
    clearTimeout(timer);
    restingOn = href;
    if (href) timer = setTimeout(() => onNext(href), REST_MS);
  };
  // Not a finger, which only rests on something by pressing it, and not something that's dragged across.
  const over = (event: PointerEvent) => {
    if (event.pointerType !== "touch" && event.buttons === 0) rest(event);
  };
  const press = (event: PointerEvent) => {
    const href = event.button === 0 ? linkAt(event.target) : null;
    if (!href) return;
    clearTimeout(timer);
    restingOn = href;
    onNext(href);
  };
  page.addEventListener("pointerover", over, { passive: true });
  page.addEventListener("focusin", rest);
  page.addEventListener("pointerdown", press, { passive: true });
  return () => {
    clearTimeout(timer);
    page.removeEventListener("pointerover", over);
    page.removeEventListener("focusin", rest);
    page.removeEventListener("pointerdown", press);
  };
}

/**
 * Fetches a page the moment it looks like it's next, so it's there by the time it opens: the pointer or the J/K
 * cursor rests on its link, or a finger or button goes down on it. One set of listeners for the whole app, so rows
 * and cards carry none.
 */
export function useFetchAhead(data: WorkspaceData | undefined) {
  const held = useHeldQueries();
  const spaces = useRef<WorkspaceData["spaces"]>([]);
  useEffect(() => {
    spaces.current = data?.spaces ?? [];
  });
  useEffect(() => watchForNext(document, (href) => fetchAhead(held, spaces.current, href)), [held]);
}
