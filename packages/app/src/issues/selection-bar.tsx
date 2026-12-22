"use client";

import { Button } from "@pantry/ui/components/button";
import { Kbd } from "@pantry/ui/components/kbd";
import {
  AnimatePresence,
  motion,
  tween,
  useMotionTransition,
  usePrefersReducedMotion,
} from "@pantry/ui/lib/motion";
import {
  CircleDashedIcon,
  CircleUserRoundIcon,
  SignalHighIcon,
  TagIcon,
  XIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { QuickEditKind } from "./quick-edit";

const EDITS: { kind: QuickEditKind; label: string; icon: ReactNode; shortcut: string }[] = [
  { kind: "status", label: "Status", icon: <CircleDashedIcon />, shortcut: "S" },
  { kind: "assignee", label: "Assignee", icon: <CircleUserRoundIcon />, shortcut: "A" },
  { kind: "labels", label: "Labels", icon: <TagIcon />, shortcut: "L" },
  { kind: "priority", label: "Priority", icon: <SignalHighIcon />, shortcut: "P" },
];

/**
 * How many issues are selected and what to do with them, floating under the list or board (its parent is
 * `relative`). The buttons open the same pickers as the S, A, L and P keys, which each button names.
 */
export function SelectionBar({
  count,
  onEdit,
  onClear,
}: {
  count: number;
  onEdit: (kind: QuickEditKind) => void;
  onClear: () => void;
}) {
  const reduceMotion = usePrefersReducedMotion();
  const enter = useMotionTransition(tween.panelEnter);
  const exit = useMotionTransition(tween.panelExit);
  // On the way out the bar still says "2 selected", not "0 selected".
  const [shown, setShown] = useState(count);
  if (count > 0 && shown !== count) setShown(count);
  const travel = reduceMotion ? 0 : 12;

  return (
    <>
      <span className="sr-only" role="status">
        {count > 0 ? `${count} selected` : ""}
      </span>
      <div className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center px-3">
        <AnimatePresence>
          {count > 0 && (
            <motion.div
              data-selection-bar
              role="group"
              aria-label="Selected issues"
              initial={{ opacity: 0, y: travel }}
              animate={{ opacity: 1, y: 0, transition: enter }}
              exit={{ opacity: 0, y: travel, transition: exit }}
              className="bg-popover text-popover-foreground shadow-overlay pointer-events-auto flex max-w-full items-center gap-0.5 rounded-[18px] p-1"
            >
              <span className="tabular pr-2.5 pl-3 text-sm whitespace-nowrap">
                <span className="font-medium">{shown}</span>
                <span className="text-muted-foreground"> selected</span>
              </span>
              <span className="bg-border mr-1 h-5 w-px shrink-0" aria-hidden />
              {EDITS.map((item) => (
                <Button
                  key={item.kind}
                  variant="ghost"
                  onClick={() => onEdit(item.kind)}
                  aria-label={`Change ${item.label.toLowerCase()}`}
                  aria-keyshortcuts={item.shortcut}
                  className="max-sm:px-2.5"
                >
                  {item.icon}
                  <span className="max-sm:hidden">{item.label}</span>
                  <Kbd aria-hidden className="max-lg:hidden pointer-coarse:hidden">
                    {item.shortcut}
                  </Kbd>
                </Button>
              ))}
              <Button
                variant="ghost"
                size="icon"
                aria-label="Clear the selection"
                title="Clear the selection (Esc)"
                onClick={onClear}
              >
                <XIcon />
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
