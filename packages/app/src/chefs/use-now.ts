"use client";

import { useEffect, useState } from "react";

/** The time, refreshed every minute: "4 min. ago" and "gone quiet" stay true on a page left open. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
