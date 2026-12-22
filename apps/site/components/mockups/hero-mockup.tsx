"use client";

import * as React from "react";
import { LayoutGroup, motion } from "motion/react";
import { Check } from "lucide-react";
import { spring, tween, useMotionTransition } from "@pantry/ui/lib/motion";
import type { StatusCategory } from "@pantry/ui/lib/issue-meta";
import { cn } from "@pantry/ui/lib/utils";
import { useSequence } from "@/components/motion/use-sequence";
import { brandName, issueKey, spaceKey } from "@/lib/content";
import { AppWindow, Mockup } from "./app-window";
import { AGENT_ISSUE, GroupHeader, IssueRow, issues, STATUS_NAME, STATUS_ORDER } from "./mock-data";

const KEY = issueKey(AGENT_ISSUE);

type Line =
  | { kind: "prompt" | "note"; text: string }
  | { kind: "tool"; name: string; args: string; moves?: StatusCategory };

/** The agent's session: one line per step. A line with `moves` moves the issue in the list too. */
const SESSION: Line[] = [
  { kind: "prompt", text: `work on ${KEY}` },
  { kind: "tool", name: "get_issue", args: `"${KEY}"` },
  { kind: "tool", name: "get_space_context", args: `"${spaceKey}"` },
  { kind: "tool", name: "update_issue", args: `"${STATUS_NAME.started}"`, moves: "started" },
  { kind: "note", text: "Changed the ranking and added 6 tests" },
  { kind: "tool", name: "add_comment", args: `"${KEY}"` },
  { kind: "tool", name: "update_issue", args: `"${STATUS_NAME.review}"`, moves: "review" },
  { kind: "note", text: `${KEY} is ready for you to review` },
];
/** How long each line holds before the next. */
const DURATIONS = [1300, 1000, 1200, 1700, 1500, 1100, 1500, 0];

/**
 * The hero's picture, live: an agent session next to the issue list it changes. It plays once, when
 * it comes into view; reduced motion shows the last frame.
 */
export function HeroMockup() {
  const ref = React.useRef<HTMLDivElement>(null);
  // The terminal has to be in view, not just the window's top: it tells the story.
  const step = useSequence(ref, DURATIONS, 0.6);
  const layout = useMotionTransition(spring.smooth);

  const status = SESSION.slice(0, step + 1).reduce<StatusCategory>(
    (current, line) => (line.kind === "tool" && line.moves) || current,
    "unstarted",
  );
  const rows = issues.map((issue) => (issue.n === AGENT_ISSUE ? { ...issue, status } : issue));

  return (
    <div>
      <Mockup
        label={`An agent told to work on ${KEY} reads the issue and the space’s context doc. In ${brandName}, the issue moves from Todo to In Progress and then to In Review.`}
      >
        <div className="relative lg:pb-12">
          <AppWindow view="list" className="h-[29rem] lg:h-[37rem]">
            <LayoutGroup>
              <div className="space-y-2 px-2 sm:px-3">
                {STATUS_ORDER.map((group) => {
                  const inGroup = rows.filter((issue) => issue.status === group);
                  return (
                    <div key={group}>
                      <motion.div layout="position" transition={layout}>
                        <GroupHeader status={group} count={inGroup.length} />
                      </motion.div>
                      {inGroup.map((issue) => (
                        <motion.div
                          key={issue.n}
                          layout="position"
                          layoutId={`hero-${issue.n}`}
                          transition={layout}
                          className={cn("relative", issue.n === AGENT_ISSUE && "z-10")}
                        >
                          <IssueRow issue={issue} selected={issue.n === AGENT_ISSUE && step > 0} />
                        </motion.div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </LayoutGroup>
          </AppWindow>
          <AgentSession
            ref={ref}
            step={step}
            className="relative z-10 mx-3 -mt-15 lg:absolute lg:top-36 lg:-right-6 lg:mx-0 lg:mt-0 lg:w-[25rem] xl:-right-10"
          />
        </div>
      </Mockup>
    </div>
  );
}

/** The terminal: dark in both themes, like most people's. */
function AgentSession({
  ref,
  step,
  className,
}: {
  ref: React.Ref<HTMLDivElement>;
  step: number;
  className?: string;
}) {
  const appear = useMotionTransition(tween.panelEnter);
  return (
    <div
      ref={ref}
      className={cn(
        "dark bg-popover text-foreground shadow-overlay border-border-strong overflow-hidden rounded-xl border font-mono text-xs leading-5",
        className,
      )}
    >
      <div className="border-border text-muted-foreground flex h-9 items-center border-b px-4">
        ~/{brandName.toLowerCase()}
      </div>
      <ol className="h-[17rem] space-y-2.5 p-4">
        {SESSION.slice(0, step + 1).map((line, index) => (
          <motion.li
            key={index}
            initial={index === 0 ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={appear}
            className="flex gap-2.5"
          >
            <SessionLine line={line} />
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

function SessionLine({ line }: { line: Line }) {
  switch (line.kind) {
    case "prompt":
      return (
        <>
          <span className="text-muted-foreground w-3.5 shrink-0 text-center">&gt;</span>
          <span>{line.text}</span>
        </>
      );
    case "note":
      return <span className="text-text-secondary pl-6">{line.text}</span>;
    case "tool":
      return (
        <>
          <Check className="text-success mt-[3px] size-3.5 shrink-0" />
          <span className="truncate">
            {line.name}
            <span className="text-muted-foreground">({line.args})</span>
          </span>
        </>
      );
  }
}
