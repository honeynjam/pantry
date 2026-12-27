"use client";

import { api } from "@pantry/backend/api";
import { chefHealth, type Chef, type ChefSigns } from "@pantry/backend/rules";
import { Button } from "@pantry/ui/components/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@pantry/ui/components/tabs";
import { useAction, useMutation } from "convex/react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "../components/confirm-dialog";
import { CopyButton } from "../components/copy-button";
import { timeAgo } from "../lib/format";
import { describeError } from "../screens/form-error";
import { SettingsGroup } from "../screens/settings/parts";
import { Snippet } from "../screens/settings/tokens";
import { dropFreshToken, freshToken, keepFreshToken, type FreshToken } from "./fresh-tokens";
import {
  ALLOWED_COMMANDS,
  chefCommands,
  chefPrompt,
  chefServerName,
  chefTokenVar,
  CLIENTS,
  tokenFile,
  type ClientId,
} from "./setup";
import { looksAgain } from "./status";
import { useNow } from "./use-now";

/**
 * The chef's agent. Until it has checked in, this is the one thing to do: paste a command and watch it start.
 * After that it only says that it runs, and how to start it again when it stopped.
 */
export function ConnectChef({ chef, agent }: { chef: Chef; agent: ChefSigns }) {
  const createToken = useAction(api.chefs.createToken);
  const revokeToken = useMutation(api.chefs.revokeToken);
  const now = useNow();
  const [secret, setSecret] = useState(() => freshToken(chef._id));
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState<"replace" | "disconnect" | null>(null);
  // Kept after the dialog closes, so its words don't change while it animates out.
  const [asked, setAsked] = useState<"replace" | "disconnect">("replace");
  const [showSetup, setShowSetup] = useState(false);
  const name = chef.displayName;
  const health = chefHealth(agent, now);
  const started = health !== "new";

  const ask = (what: "replace" | "disconnect") => {
    setAsked(what);
    setConfirming(what);
  };
  async function make() {
    setPending(true);
    try {
      const made = (await createToken({ chefId: chef._id })).token;
      const fresh = { token: made, renewed: true };
      keepFreshToken(chef._id, fresh);
      setSecret(fresh);
    } catch (err) {
      toast.error(describeError(err, "Couldn't create the token."));
    } finally {
      setPending(false);
    }
  }

  return (
    <SettingsGroup
      title={started ? "Agent" : `Start ${name}`}
      actions={
        started ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => ask("disconnect")}>
              Disconnect
            </Button>
            <Button size="sm" variant="ghost" onClick={() => ask("replace")}>
              New token
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="border-border bg-surface flex flex-col gap-5 rounded-lg border p-4">
        {started && (
          <div className="flex items-center gap-4 max-sm:flex-col max-sm:items-start">
            <p className="text-text-secondary flex-1 text-sm text-pretty" role="status">
              <Health name={name} agent={agent} health={health} now={now} />
            </p>
            <Button
              variant="secondary"
              aria-expanded={showSetup}
              onClick={() => setShowSetup(!showSetup)}
            >
              {showSetup ? "Hide setup" : health === "running" ? "Show setup" : "Start it again"}
            </Button>
          </div>
        )}
        {!started && !secret && (
          <div className="flex items-center gap-4 max-sm:flex-col max-sm:items-start">
            <p className="text-text-secondary flex-1 text-sm text-pretty">
              {name} needs an agent on your computer to do the work: Claude Code, Codex or Cursor.
              You get one command to paste, with a new token in it.
            </p>
            <Button variant="secondary" disabled={pending} onClick={() => void make()}>
              {pending ? "Creating…" : "Get the command"}
            </Button>
          </div>
        )}
        {(started ? showSetup : secret !== null) && (
          <Setup chef={chef} secret={secret} started={started} tried={agent.seenAt !== null} />
        )}
      </div>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={asked === "replace" ? `New token for ${name}?` : `Disconnect ${name}?`}
        description={
          asked === "replace"
            ? `The current token stops working at once, so ${name} stops until you set it up again with the new one.`
            : `${name} stops at once. The issues it has stay with it until you take them over.`
        }
        confirmLabel={asked === "replace" ? "Create new token" : "Disconnect"}
        destructive={asked === "disconnect"}
        onConfirm={async () => {
          if (asked === "replace") return make();
          try {
            await revokeToken({ chefId: chef._id });
            dropFreshToken(chef._id);
            setSecret(null);
          } catch (err) {
            toast.error(describeError(err, "Couldn't disconnect it."));
          }
        }}
      />
    </SettingsGroup>
  );
}

/** Whether it runs, and if not, what to look at. */
function Health({
  name,
  agent,
  health,
  now,
}: {
  name: string;
  agent: ChefSigns;
  health: ReturnType<typeof chefHealth>;
  now: number;
}) {
  const seen = agent.seenAt === null ? "" : `Last seen ${timeAgo(agent.seenAt, now)}.`;
  const [title, detail] = {
    new: ["", ""],
    running: [`${name} is running.`, looksAgain(agent, now) ?? seen],
    away: [
      `${name} hasn't been seen for a while.`,
      `${seen} It only runs while its terminal is open and the computer is awake.`,
    ],
    stopped: [
      `${name} has stopped.`,
      `${seen} It only runs while its terminal is open and the computer is awake.`,
    ],
    failing: [
      `${name} can't work.`,
      "Its agent starts but doesn't check in. Its terminal says why: often it's signed out or out of quota.",
    ],
  }[health];
  return (
    <>
      <span className="text-foreground">{title}</span> {detail}
    </>
  );
}

/** `number` is left out when there's only one thing to do. */
function Step({
  number,
  title,
  children,
}: {
  number?: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3">
      {number !== undefined && (
        <span className="bg-surface-muted text-text-secondary tabular flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium">
          {number}
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <span className="text-foreground text-sm font-medium">{title}</span>
        {children}
      </div>
    </li>
  );
}

const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-text-secondary text-sm text-pretty">{children}</p>
);

/** The one thing to copy in a step, so its button says so instead of being a small icon. */
const Commands = ({ text, label }: { text: string; label: string }) => (
  <>
    <pre className="bg-surface-muted text-foreground max-h-60 overflow-y-auto rounded-md p-3 font-mono text-xs leading-5 wrap-anywhere whitespace-pre-wrap">
      <code>{text}</code>
    </pre>
    <CopyButton text={text} label={label} variant="secondary" className="self-start">
      {label}
    </CopyButton>
  </>
);

/** What each client may do without anyone there to say yes. */
function permissions(client: ClientId, does: "work" | "review"): string {
  if (client === "codex")
    return "Codex may change files in that folder and use the network without asking.";
  if (client === "cursor") return "Cursor runs any command without asking (--force).";
  const commands = `${ALLOWED_COMMANDS.slice(0, -1).join(", ")} or ${ALLOWED_COMMANDS.at(-1)}`;
  return does === "review"
    ? `It may run ${commands} without asking. If your project needs more, add it to --allowedTools.`
    : `It may edit files and run ${commands} without asking. If your project needs more, add it to --allowedTools.`;
}

function Setup({
  chef,
  secret,
  started,
  tried,
}: {
  chef: Chef;
  secret: FreshToken | null;
  /** It has checked in before, so it's connected: only starting it is left. */
  started: boolean;
  /** The command runs somewhere, but its agent hasn't checked in. */
  tried: boolean;
}) {
  const [client, setClient] = useState<ClientId>("claude-code");
  const [scheduler, setScheduler] = useState(false);
  const name = chef.displayName;
  const work = { name, does: chef.chef.does };
  const origin = window.location.origin;
  const { file, connect, run, again } = chefCommands(client, work, { origin, ...secret });
  // With a new token everything has to be set up. Without one, it's a restart where it ran before.
  const command = scheduler ? connect : secret ? `${connect}\n\n${run}` : again;
  const steps: { title: string; body: ReactNode }[] = [];
  if (file)
    steps.push({
      title: `Add this to ${file.path} in your project`,
      body: <Snippet text={file.text} label={`Copy ${file.path}`} />,
    });
  if (!scheduler || secret)
    steps.push({
      title: "Run this in a terminal, in your project's folder",
      body: (
        <>
          <Commands text={command} label="Copy command" />
          {!scheduler && (
            <Note>
              Leave the terminal open. {name} starts now, then looks for work: every minute while
              things are moving, at most 10 minutes apart when it&apos;s quiet. It only uses your
              agent&apos;s quota when there&apos;s something to do. Ctrl+C stops it, twice while
              it&apos;s working. {permissions(client, chef.chef.does)}
            </Note>
          )}
          {!secret && (
            <Note>
              This is for the computer it ran on before, where its token is saved. For another one,
              create a new token first.
            </Note>
          )}
        </>
      ),
    });
  if (scheduler)
    steps.push({
      title: "Schedule these instructions",
      body: (
        <>
          <Commands text={chefPrompt(work)} label="Copy instructions" />
          <Note>
            Use your agent app&apos;s scheduled tasks, or cron, in the same folder and with a fresh
            session each time. Allow {chefServerName(name)} to run without asking, or {name} stops
            at its first step.
            {client !== "claude-code" &&
              ` It needs the token as ${chefTokenVar(name)}, which is saved in ${tokenFile(name, origin)}.`}
          </Note>
        </>
      ),
    });

  return (
    <Tabs value={client} onValueChange={(value) => setClient(value as ClientId)} className="gap-4">
      <TabsList>
        {CLIENTS.map((option) => (
          <TabsTrigger key={option.id} value={option.id}>
            {option.label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={client} className="flex flex-col gap-5">
        <ol className="flex flex-col gap-5">
          {steps.map((step, index) => (
            <Step
              key={step.title}
              number={started && steps.length === 1 ? undefined : index + 1}
              title={step.title}
            >
              {step.body}
            </Step>
          ))}
          {!started && (
            <Step number={steps.length + 1} title={`Wait for ${name} to check in`}>
              <p className="text-text-secondary text-sm text-pretty" role="status">
                {tried
                  ? `The command runs, but ${name}'s agent hasn't checked in. Look at what it says in the terminal: often it has to sign in first.`
                  : "Nothing yet. This page changes by itself when it does, usually within a minute."}
              </p>
            </Step>
          )}
        </ol>
        <Button
          variant="ghost"
          size="sm"
          className="-ml-1 self-start"
          onClick={() => setScheduler(!scheduler)}
        >
          {scheduler ? "Run it in a terminal instead" : "Use a scheduler instead"}
        </Button>
      </TabsContent>
    </Tabs>
  );
}
