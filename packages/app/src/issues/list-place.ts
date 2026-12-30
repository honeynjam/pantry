"use client";

import type { Id } from "@pantry/backend/dataModel";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { cameBackTo, openingPath } from "../came-back";
import { screenAt, useNavigation } from "../navigation";
import type { ListIssue } from "./lookups";

/**
 * Where someone was in a list, My issues or a board, to put it back when they come back from an issue (`Esc`, the
 * browser's back button). Opened any other way it starts at its top. Per tab, in memory: only ids and positions.
 */
type Place = {
  /** What was in the list, in the order on screen. */
  order: Spot[];
  /** The row that's put back where it was. */
  row: Pinned | null;
  /** Whether that's the issue that was opened, or the one J and K were on: it's marked again, and gets the focus. */
  marked: boolean;
  /** Each column of a board scrolls by itself: the first card on screen in the ones that were. */
  columns: Pinned[];
  /** How high each card was: off screen the browser only guesses it, and everything below would be a bit off. */
  heights: Map<Id<"issues">, number>;
};
/** An issue and the section it's in. */
export type Spot = { _id: Id<"issues">; statusId: Id<"statuses"> };
/** By issue and not by pixels: the list may have changed. */
type Pinned = { id: Id<"issues">; x: number; y: number };

const places = new Map<string, Place>();
const MOST_PLACES = 20;

/** Rows scroll under a header of this height (space.tsx, board.tsx), like the lists' `scroll-pt-10`. */
const HEADER = 40;

/**
 * The issue to go back to: the one that was left, or the one that took its place if it was moved or is gone. People
 * go down a list and change one after the other: following a moved issue would lose their place.
 */
export function inPlaceOf(
  left: Id<"issues">,
  before: ReadonlyArray<Spot>,
  now: ReadonlyArray<Spot>,
): Id<"issues"> | null {
  const there = new Set(now.map((spot) => spot._id));
  const from = before.findIndex((spot) => spot._id === left);
  const next = before.slice(from + 1).find((spot) => there.has(spot._id));
  const previous = before.slice(0, Math.max(0, from)).findLast((spot) => there.has(spot._id));
  if (there.has(left)) {
    const at = now.findIndex((spot) => spot._id === left);
    if (from < 0 || now[at + 1]?._id === next?._id || now[at - 1]?._id === previous?._id)
      return left;
  }
  // The end of a section: the row above it is nearer than the next section.
  const section = before[from]?.statusId;
  const near = [next, previous].find((spot) => spot?.statusId === section);
  return (near ?? next ?? previous)?._id ?? null;
}

const rowOf = (container: HTMLElement | null, id: Id<"issues">) =>
  container?.querySelector<HTMLElement>(`[data-issue-id="${id}"]`) ?? null;

/** A board's cards. A list's rows are all as high as each other. */
const cardsIn = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLElement>("[data-card]"),
];

/** The focusable part of an issue's row (its title link) or card. */
export function focusTarget(container: HTMLElement | null, id: Id<"issues">): HTMLElement | null {
  const row = rowOf(container, id);
  return row?.querySelector<HTMLElement>("[data-issue-focus]") ?? row;
}

function pin(container: HTMLElement, row: HTMLElement): Pinned {
  const [from, at] = [container.getBoundingClientRect(), row.getBoundingClientRect()];
  return {
    id: row.dataset.issueId as Id<"issues">,
    x: at.left - from.left,
    y: at.top - from.top,
  };
}

/** Scrolls what's around a row, its column first and then the board, until the row is where it was. */
function putBack(container: HTMLElement, { id, x, y }: Pinned) {
  const row = rowOf(container, id);
  if (!row) return;
  for (let around = row.parentElement; around; around = around.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(around).overflow)) {
      const now = pin(container, row);
      around.scrollTop += now.y - y;
      around.scrollLeft += now.x - x;
    }
    if (around === container) return;
  }
}

function firstOnScreen(scroller: HTMLElement, header: number): HTMLElement | undefined {
  const top = scroller.getBoundingClientRect().top + header;
  return [...scroller.querySelectorAll<HTMLElement>("[data-issue-id]")].find(
    (row) => row.getBoundingClientRect().bottom > top,
  );
}

function isOnScreen(container: HTMLElement, row: HTMLElement) {
  const [box, at] = [container.getBoundingClientRect(), row.getBoundingClientRect()];
  return at.bottom > box.top && at.top < box.bottom && at.right > box.left && at.left < box.right;
}

/** The issue whose page is opening. */
function openedIssue(issues: ReadonlyArray<{ _id: Id<"issues">; key: string }>) {
  const at = screenAt(openingPath());
  if (at?.screen !== "issue") return undefined;
  return issues.find((issue) => issue.key === at.issueKey.toUpperCase())?._id;
}

function useAddress() {
  const { pathname, search } = useNavigation();
  return pathname + search;
}

/** The place to put back, when someone has just come back to this list. */
export function useReturn(ordered: ReadonlyArray<Spot>) {
  const address = useAddress();
  const [back] = useState(() => {
    const place = cameBackTo(address) ? places.get(address) : undefined;
    if (!place?.row) return null;
    const id = inPlaceOf(place.row.id, place.order, ordered);
    return id ? { ...place, row: { ...place.row, id }, marked: place.marked ? id : null } : null;
  });
  return back;
}

/** Puts it back before the first paint, and remembers the place when the list goes. */
export function useListPlace({
  back,
  ordered,
  cursor,
  container,
}: {
  back: ReturnType<typeof useReturn>;
  ordered: ReadonlyArray<ListIssue>;
  cursor: Id<"issues"> | null;
  container: RefObject<HTMLElement | null>;
}) {
  const address = useAddress();
  const latest = useRef({ address, ordered, cursor, container });
  useLayoutEffect(() => {
    latest.current = { address, ordered, cursor, container };
  });

  useLayoutEffect(() => {
    const element = container.current;
    if (!back || !element) return;
    for (const card of cardsIn(element)) {
      const height = back.heights.get(card.dataset.issueId as Id<"issues">);
      if (height) card.style.containIntrinsicHeight = `auto ${height}px`;
    }
    for (const row of [...back.columns, back.row]) putBack(element, row);
    if (back.marked) focusTarget(element, back.marked)?.focus({ preventScroll: true });
  }, [back, container]);

  useLayoutEffect(
    () => () => {
      const list = latest.current;
      const element = list.container.current;
      if (element) remember(list.address, placeIn(element, list.ordered, list.cursor));
    },
    [],
  );
}

function placeIn(
  container: HTMLElement,
  ordered: ReadonlyArray<ListIssue>,
  cursor: Id<"issues"> | null,
): Place {
  const marked = [openedIssue(ordered), cursor]
    .map((id) => (id ? rowOf(container, id) : null))
    .find((row) => row && isOnScreen(container, row));
  const row = marked ?? firstOnScreen(container, HEADER);
  return {
    order: ordered.map(({ _id, statusId }) => ({ _id, statusId })),
    row: row ? pin(container, row) : null,
    marked: Boolean(marked),
    columns: [...container.querySelectorAll<HTMLElement>("[data-column]")]
      .filter((column) => column.scrollTop > 0)
      .flatMap((column) => firstOnScreen(column, 0) ?? [])
      .map((card) => pin(container, card)),
    heights: new Map(
      cardsIn(container).map((card) => [card.dataset.issueId as Id<"issues">, card.offsetHeight]),
    ),
  };
}

function remember(address: string, place: Place) {
  places.delete(address);
  places.set(address, place);
  if (places.size > MOST_PLACES) places.delete(places.keys().next().value!);
}

/** The lists that show the older done issues too, until they're hidden again. */
const olderDone = new Set<string>();

/** Whether the older done issues are shown: not at first, but still so when someone comes back. */
export function useOlderDone() {
  const address = useAddress();
  const [shown, setShown] = useState(() => cameBackTo(address) && olderDone.has(address));
  useEffect(() => {
    if (shown) olderDone.add(address);
    else olderDone.delete(address);
  }, [address, shown]);
  return [shown, setShown] as const;
}
