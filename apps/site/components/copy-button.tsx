"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@pantry/ui/components/button";
import { AnimatePresence, motion, spring, useMotionTransition } from "@pantry/ui/lib/motion";

/** True for a moment after a copy, so the button can say so. */
export function useCopied(): [boolean, (text: string) => void] {
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const copy = React.useCallback((text: string) => {
    void navigator.clipboard.writeText(text).then(() => setCopied(true));
  }, []);
  return [copied, copy];
}

/** The copy icon, swapping to a check once it's done. */
export function CopyIcon({ copied, className }: { copied: boolean; className?: string }) {
  const swap = useMotionTransition(spring.snappy);
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={copied ? "copied" : "copy"}
        initial={{ opacity: 0, scale: 0.6 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.6 }}
        transition={swap}
        className="flex"
      >
        {copied ? <Check className={className} /> : <Copy className={className} />}
      </motion.span>
    </AnimatePresence>
  );
}

export function CopyButton({ text, className }: { text: string; className?: string }) {
  const [copied, copy] = useCopied();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className={className}
      aria-label={copied ? "Copied" : "Copy to clipboard"}
      onClick={() => copy(text)}
    >
      <CopyIcon copied={copied} />
    </Button>
  );
}
