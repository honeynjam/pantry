"use client";

import * as React from "react";
import { useInView, useReducedMotion } from "motion/react";
import { useHydrated } from "./use-hydrated";

/**
 * Steps through a picture's "live" moments once, on a timer, only while `amount` of `ref` is on screen.
 * `durations[i]` is how long step i holds before the next; it stays on the last step.
 * Reduced motion: it shows the last step from the start.
 */
export function useSequence(
  ref: React.RefObject<Element | null>,
  durations: readonly number[],
  amount = 0.4,
): number {
  const hydrated = useHydrated();
  const reduce = useReducedMotion() && hydrated;
  const inView = useInView(ref, { amount });
  const [step, setStep] = React.useState(0);
  const last = durations.length - 1;

  React.useEffect(() => {
    if (reduce || !inView || step >= last) return;
    const timer = window.setTimeout(() => setStep(step + 1), durations[step]);
    return () => window.clearTimeout(timer);
  }, [step, last, inView, reduce, durations]);

  return reduce ? last : step;
}
