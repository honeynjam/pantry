"use client";

import { useEffect, useState } from "react";
import { QUIET_LINK } from "./auth-layout";
import { STALL_AFTER_MS } from "./loading";

/** Shown under a form whose submit has been pending for a while. */
export function SlowHint({ pending }: { pending: boolean }) {
  // Mounted only while pending, so the timer starts fresh on every submit.
  return pending ? <SlowHintAfterDelay /> : null;
}

function SlowHintAfterDelay() {
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setStalled(true), STALL_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!stalled) return null;
  return (
    <p role="status" className="text-muted-foreground text-center text-xs">
      This is taking longer than usual.{" "}
      <button type="button" onClick={() => window.location.reload()} className={QUIET_LINK}>
        Reload
      </button>
    </p>
  );
}
