"use client";

import { useReducedMotion, type Transition } from "motion/react";
import { motionTokensV2 } from "../arc/motion-tokens";

/** Outside packages/ui, import `motion` (and `AnimatePresence`) from here (lint enforces it), next to the tokens it animates with. */
export { AnimatePresence, motion } from "motion/react";

/**
 * Motion tokens: the only timing values the app animates with. They are Arc UI's v2 presets
 * (../arc/motion-tokens.ts) under the app's names; the CSS mirrors are in styles/globals.css and
 * arc/foundation.css (--duration-*, --ease-*, --ease-spring-*).
 *
 * Rules: animate transform and opacity; one continuous movement per state change; springs for
 * anything the user can reverse; exits faster than entrances; every animation has a reduced-motion
 * branch that keeps the end state and drops the travel.
 */

/** Springs. Critically damped, so nothing overshoots. */
export const spring = {
  /** Panels, heights, drawers, sidebar width, anything that reports state. */
  smooth: motionTokensV2.spring.smooth,
  /** Presses, small indicators, icon swaps. */
  snappy: motionTokensV2.spring.snappy,
  /** Shared highlights via layoutId (tabs, list selection, menus). */
  morph: motionTokensV2.spring.morph,
} as const satisfies Record<string, Transition>;

/** Tween durations in seconds. */
export const duration = {
  instant: motionTokensV2.duration.instant,
  fast: motionTokensV2.duration.fast,
  exit: motionTokensV2.duration.exit,
  standard: motionTokensV2.duration.standard,
} as const;

/** Cubic-bezier eases as motion arrays. */
export const ease = {
  /** Entrances: moves at once, settles softly. */
  out: motionTokensV2.ease.enter,
  /** Exits: accelerates away. */
  in: motionTokensV2.ease.exit,
  /** Movement between two on-screen positions. */
  inOut: motionTokensV2.ease.inOut,
} as const satisfies Record<string, readonly [number, number, number, number]>;

/** Press feedback scale (elements that anchor a menu or popover don't scale). */
export const pressScale = motionTokensV2.press.scale;

export const tween = {
  enter: { duration: duration.fast, ease: ease.out },
  exit: { duration: duration.instant, ease: ease.in },
  panelEnter: { duration: duration.standard, ease: ease.out },
  panelExit: { duration: duration.exit, ease: ease.in },
} as const satisfies Record<string, Transition>;

/**
 * Marketing reveals (apps/site only; the app never uses these). Longer and softer than the app
 * tokens because they run once, as content arrives, not in answer to an action.
 * `words`: headline words rise out of a blur one after another. `block`: a section fades up once
 * when it scrolls into view. Reduced motion drops the blur and travel and keeps a short fade.
 */
export const reveal = {
  words: { duration: 0.8, ease: ease.out, stagger: 0.045, blur: 10, distance: "0.35em" },
  block: { duration: 0.7, ease: ease.out, stagger: 0.08, distance: 16 },
  /** How much of an element must be on screen before it reveals. */
  amount: 0.5,
} as const;

/** The reduced-motion branch: no travel, a short opacity cross-fade keeps feedback. */
export const reducedTransition = {
  duration: duration.instant,
  ease: "linear",
} as const satisfies Transition;

/**
 * Pick a transition with its reduced-motion branch.
 * `useMotionTransition(spring.morph)` → the spring, or a short fade when the user asks for less motion.
 */
export function useMotionTransition(transition: Transition): Transition {
  const reduce = useReducedMotion();
  return reduce ? reducedTransition : transition;
}

/** Whether to drop travel (translate / scale / layout). Wraps motion's `useReducedMotion`. */
export function usePrefersReducedMotion(): boolean {
  return useReducedMotion() ?? false;
}
