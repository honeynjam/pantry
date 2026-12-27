"use client";

import { chefHealth, type Chef, type ChefSigns } from "@pantry/backend/rules";
import { Badge } from "@pantry/ui/components/badge";
import { Button } from "@pantry/ui/components/button";
import { ChoiceCards } from "@pantry/ui/components/choice-cards";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@pantry/ui/components/dialog";
import { SegmentedControl } from "@pantry/ui/components/segmented-control";
import { CircleCheckIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { CopyButton } from "../components/copy-button";
import { Snippet } from "../screens/settings/tokens";
import { useShortcutScope } from "../use-shortcuts";
import type { FreshToken } from "./fresh-tokens";
import { Health } from "./health";
import {
  chefCommands,
  chefPrompt,
  CLIENTS,
  permissions,
  setupTips,
  type ClientId,
  type Place,
  type Tip,
} from "./setup";

type SetupProps = {
  chef: Chef;
  agent: ChefSigns;
  secret: FreshToken | null;
  now: number;
};

/**
 * Everything needed to get a chef going on a computer and keep it going. The first choices are the ones that
 * suit most people, so it can be read as: copy, paste, wait for the line at the bottom to change.
 */
export function SetupDialog({
  open,
  onOpenChange,
  ...props
}: SetupProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  useShortcutScope("overlay", open);
  // Here rather than in the content, so closing and opening it again keeps what you chose.
  const [client, setClient] = useState<ClientId>("claude-code");
  const [place, setPlace] = useState<Place>("terminal");
  const title = useRef<HTMLHeadingElement>(null);
  const name = props.chef.displayName;
  const running = chefHealth(props.agent, props.now) === "running";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The title takes the focus: a ring on the first choice would look like something to answer. */}
      <DialogContent initialFocus={title} className="top-[min(6dvh,4rem)] sm:max-w-4xl">
        {/* Never taller than the window: the steps scroll, the status and its button stay. */}
        <div className="flex max-h-[calc(100dvh-min(6dvh,4rem)-4.5rem)] min-w-0 flex-col gap-5">
          <DialogHeader>
            <DialogTitle ref={title} tabIndex={-1} className="outline-none">
              Set up {name}
            </DialogTitle>
            <DialogDescription>
              Its agent runs on your own computer, never in Pantry. Copy, paste, and it gets going.
            </DialogDescription>
          </DialogHeader>
          <div className="-mx-6 grid min-h-0 gap-x-8 gap-y-6 overflow-y-auto px-6 py-0.5 md:grid-cols-[minmax(0,1fr)_17rem]">
            <div className="flex min-w-0 flex-col gap-5">
              <div className="flex flex-col items-start gap-3">
                <SegmentedControl
                  aria-label="Agent"
                  value={client}
                  onValueChange={setClient}
                  options={CLIENTS.map(({ id, label }) => ({ value: id, label }))}
                />
                <ChoiceCards
                  aria-label="Where it runs"
                  className="w-full"
                  value={place}
                  onValueChange={setPlace}
                  options={[
                    {
                      value: "terminal",
                      title: "In a terminal",
                      badge: <Badge variant="default">Recommended</Badge>,
                      description:
                        "Its agent only starts when there's work, so waiting uses none of your quota.",
                    },
                    {
                      value: "schedule",
                      title: "On a schedule",
                      description:
                        "For work with a rhythm, like a draft every morning. Every start uses some quota.",
                    },
                  ]}
                />
              </div>
              <Steps {...props} client={client} place={place} running={running} />
            </div>
            <Tips
              title={
                place === "terminal" ? "Before you leave it running" : "Before you schedule it"
              }
              tips={setupTips(place, client, { name }, window.location.origin)}
            />
          </div>
          <div className="border-border-subtle -mx-6 flex items-center gap-4 border-t px-6 pt-4">
            <SetupStatus {...props} place={place} />
            <Button
              variant={running ? "default" : "secondary"}
              className="ml-auto"
              onClick={() => onOpenChange(false)}
            >
              {running ? "Done" : "Close"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** What to do, in order. With a new token everything has to be set up; without one, it's a restart. */
function Steps({
  chef,
  secret,
  client,
  place,
  running,
}: SetupProps & { client: ClientId; place: Place; running: boolean }) {
  const name = chef.displayName;
  const work = { name, does: chef.chef.does };
  const { file, connect, run, again } = chefCommands(client, work, {
    origin: window.location.origin,
    ...secret,
  });
  // The first thing to copy is the one to do next, until it has worked.
  const primary = running ? "secondary" : "default";
  const steps: { title: string; body: ReactNode }[] = [];
  if (file)
    steps.push({
      title: `Add this to ${file.path} in your project`,
      body: <Snippet text={file.text} label={`Copy ${file.path}`} />,
    });
  if (place === "terminal")
    steps.push({
      title: "Run this in a terminal, in your project's folder",
      body: (
        <>
          <Commands
            text={secret ? `${connect}\n\n${run}` : again}
            label="Copy command"
            variant={primary}
          />
          <Note>
            {name} starts now, then looks for work by itself: every minute while things are moving,
            at most 10 minutes apart when it&apos;s quiet. Ctrl+C stops it, twice while it&apos;s
            working.
          </Note>
          <Note>
            <WithCode text={permissions(client, chef.chef.does)} />
          </Note>
          {secret ? (
            <Note>It works on macOS, Linux and WSL. On Windows without WSL, use a schedule.</Note>
          ) : (
            <Note>
              This is for the computer it ran on before, where its token is saved. For another one,
              close this and create a new token first.
            </Note>
          )}
        </>
      ),
    });
  else {
    if (secret)
      steps.push({
        title: "Run this once in a terminal, in your project's folder",
        body: <Commands text={connect} label="Copy command" variant={primary} />,
      });
    steps.push({
      title: "Schedule these instructions, in the same folder",
      body: (
        <>
          <Commands
            text={chefPrompt(work)}
            label="Copy instructions"
            variant={secret ? "secondary" : primary}
          />
          <Note>
            Use your agent app&apos;s scheduled tasks, or cron. The computer has to be on when it
            starts.
          </Note>
        </>
      ),
    });
  }
  return (
    <ol className="flex flex-col gap-5">
      {steps.map((step, index) => (
        <li key={step.title} className="flex gap-3">
          {steps.length > 1 && (
            <span className="bg-surface-muted text-text-secondary tabular flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium">
              {index + 1}
            </span>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
            <h3 className="text-foreground text-sm font-medium tracking-normal">{step.title}</h3>
            {step.body}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Tips({ title, tips }: { title: string; tips: Tip[] }) {
  return (
    <aside
      aria-labelledby="setup-tips"
      className="border-border-subtle flex min-w-0 flex-col gap-4 max-md:border-t max-md:pt-5 md:border-l md:pl-6"
    >
      <h3 id="setup-tips" className="text-text-secondary text-sm tracking-normal">
        {title}
      </h3>
      <ul className="flex flex-col gap-5">
        {tips.map((tip) => (
          <li key={tip.title} className="flex flex-col gap-1.5">
            <h4 className="text-foreground text-sm font-medium tracking-normal">{tip.title}</h4>
            <p className="text-text-secondary text-xs leading-5 text-pretty">
              <WithCode text={tip.text} />
            </p>
            {tip.command && <Snippet text={tip.command} label={`Copy ${tip.command}`} />}
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** Whether it worked: the one thing that can't be read from the terminal. */
function SetupStatus({ chef, agent, now, place }: SetupProps & { place: Place }) {
  const name = chef.displayName;
  const health = chefHealth(agent, now);
  return (
    <p className="text-text-secondary flex min-w-0 gap-2 text-sm text-pretty" role="status">
      {health === "running" && (
        <CircleCheckIcon className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
      )}
      <span>
        {health !== "new" ? (
          <Health name={name} agent={agent} now={now} />
        ) : agent.seenAt !== null ? (
          `The command runs, but ${name}'s agent hasn't checked in. Look at what it says in the terminal: often it has to sign in first.`
        ) : place === "terminal" ? (
          `Waiting for ${name} to check in. This changes by itself, usually within a minute.`
        ) : (
          `Waiting for ${name} to check in. This changes by itself the first time it starts.`
        )}
      </span>
    </p>
  );
}

const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-text-secondary text-sm text-pretty">{children}</p>
);

/** Text with what's between backticks shown as code. */
const WithCode = ({ text }: { text: string }) =>
  text.split("`").map((part, index) =>
    index % 2 === 0 ? (
      part
    ) : (
      <code key={index} className="text-foreground font-mono text-xs wrap-anywhere">
        {part}
      </code>
    ),
  );

/** The one thing to copy in a step, so its button says so instead of being a small icon. */
const Commands = ({
  text,
  label,
  variant,
}: {
  text: string;
  label: string;
  variant: "default" | "secondary";
}) => (
  <>
    <pre className="bg-surface-muted text-foreground max-h-48 overflow-y-auto rounded-md p-3 font-mono text-xs leading-5 wrap-anywhere whitespace-pre-wrap">
      <code>{text}</code>
    </pre>
    <CopyButton text={text} label={label} variant={variant} className="self-start">
      {label}
    </CopyButton>
  </>
);
