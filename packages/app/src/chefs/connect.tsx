"use client";

import { api } from "@pantry/backend/api";
import type { Chef } from "@pantry/backend/rules";
import { Button } from "@pantry/ui/components/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@pantry/ui/components/tabs";
import { useAction, useMutation } from "convex/react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "../components/confirm-dialog";
import { CopyButton } from "../components/copy-button";
import { timeAgo } from "../lib/format";
import { describeError } from "../screens/form-error";
import {
  claudeCodeSnippet,
  codexSnippet,
  cursorEnvSnippet,
  cursorSnippet,
  mcpUrl,
} from "../screens/settings/mcp-snippets";
import { SettingsGroup } from "../screens/settings/parts";
import { Snippet } from "../screens/settings/tokens";
import { chefPrompt, chefServerName, chefTokenVar } from "./setup";

type TokenInfo = { tokenPrefix: string; createdAt: number; lastUsedAt: number | null } | null;

/** The chef's agent: its token, how to add it to a client, and the instructions to put on a schedule. */
export function ConnectChef({ chef, token }: { chef: Chef; token: TokenInfo }) {
  const createToken = useAction(api.chefs.createToken);
  const revokeToken = useMutation(api.chefs.revokeToken);
  const [secret, setSecret] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState<"replace" | "disconnect" | null>(null);
  // Kept after the dialog closes, so its words don't change while it animates out.
  const [asked, setAsked] = useState<"replace" | "disconnect">("replace");
  const name = chef.displayName;
  // Once an agent has checked in, the steps are only there for whoever asks.
  const [showSteps, setShowSteps] = useState(false);
  const settled = token !== null && token.lastUsedAt !== null && !secret;

  const ask = (what: "replace" | "disconnect") => {
    setAsked(what);
    setConfirming(what);
  };
  async function make() {
    setPending(true);
    try {
      setSecret((await createToken({ chefId: chef._id })).token);
    } catch (err) {
      toast.error(describeError(err, "Couldn't create the token."));
    } finally {
      setPending(false);
    }
  }

  return (
    <SettingsGroup
      title="Agent"
      hint={
        token
          ? token.lastUsedAt
            ? `Checked in ${timeAgo(token.lastUsedAt)}`
            : "Connected, hasn't checked in yet"
          : "Not connected"
      }
      actions={
        token && !secret ? (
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
        {settled && !showSteps ? (
          <div className="flex items-center gap-4">
            <p className="text-text-secondary flex-1 text-sm text-pretty">
              An agent works as {name} with the token{" "}
              <code className="text-foreground font-mono text-xs">{token.tokenPrefix}…</code>
            </p>
            <Button variant="secondary" onClick={() => setShowSteps(true)}>
              Show setup
            </Button>
          </div>
        ) : !token && !secret ? (
          <div className="flex items-center gap-4 max-sm:flex-col max-sm:items-start">
            <p className="text-text-secondary flex-1 text-sm text-pretty">
              {name} needs an agent to do the work. Create its token, add it to Claude Code, Codex
              or Cursor on the machine it runs on, and put its instructions on a schedule.
            </p>
            <Button variant="secondary" disabled={pending} onClick={() => void make()}>
              {pending ? "Creating…" : "Create token"}
            </Button>
          </div>
        ) : (
          <Steps chef={chef} secret={secret} />
        )}
      </div>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={asked === "replace" ? `New token for ${name}?` : `Disconnect ${name}?`}
        description={
          asked === "replace"
            ? "The current token stops working at once. Update the agent with the new one."
            : `${name}'s token stops working at once. What it has stays with it until you take it back.`
        }
        confirmLabel={asked === "replace" ? "Create new token" : "Disconnect"}
        destructive={asked === "disconnect"}
        onConfirm={async () => {
          if (asked === "replace") return make();
          try {
            await revokeToken({ chefId: chef._id });
          } catch (err) {
            toast.error(describeError(err, "Couldn't disconnect it."));
          }
        }}
      />
    </SettingsGroup>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="bg-surface-muted text-text-secondary tabular flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium">
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <span className="text-foreground text-sm font-medium">{title}</span>
        {children}
      </div>
    </li>
  );
}

function Steps({ chef, secret }: { chef: Chef; secret: string | null }) {
  const url = mcpUrl(window.location.origin);
  const name = chef.displayName;
  const server = chefServerName(name);
  const tokenVar = chefTokenVar(name);
  const token = secret ?? undefined;
  const prompt = chefPrompt({ name, job: chef.chef.job, does: chef.chef.does });
  return (
    <ol className="flex flex-col gap-5">
      <Step number={1} title={`Add ${name} to your agent`}>
        {secret ? (
          <p className="text-text-secondary text-sm text-pretty">
            The token is in the command. Copy it now: you won&apos;t see it again.
          </p>
        ) : (
          <p className="text-text-secondary text-sm text-pretty">
            The token was only shown once. Create a new one if you need to set this up again.
          </p>
        )}
        <Tabs defaultValue="claude-code" className="gap-3">
          <TabsList>
            <TabsTrigger value="claude-code">Claude Code</TabsTrigger>
            <TabsTrigger value="codex">Codex</TabsTrigger>
            <TabsTrigger value="cursor">Cursor</TabsTrigger>
          </TabsList>
          <TabsContent value="claude-code" className="flex flex-col gap-2">
            <Snippet
              text={claudeCodeSnippet(url, token, server)}
              label="Copy Claude Code command"
            />
            <p className="text-text-secondary text-xs text-pretty">
              Run it in the folder of the project {name} works on.
            </p>
          </TabsContent>
          <TabsContent value="codex" className="flex flex-col gap-2">
            <Snippet text={cursorEnvSnippet(token, tokenVar)} label="Copy environment line" />
            <Snippet text={codexSnippet(url, server, tokenVar)} label="Copy Codex command" />
          </TabsContent>
          <TabsContent value="cursor" className="flex flex-col gap-2">
            <Snippet text={cursorEnvSnippet(token, tokenVar)} label="Copy environment line" />
            <Snippet text={cursorSnippet(url, server, tokenVar)} label="Copy Cursor config" />
          </TabsContent>
        </Tabs>
      </Step>
      <Step number={2} title="Give it these instructions, on a schedule">
        <p className="text-text-secondary text-sm text-pretty">
          Every 15 to 30 minutes works well, in a fresh session each time. Use your agent app&apos;s
          scheduled tasks, or cron.
        </p>
        <div className="bg-surface-muted relative rounded-md">
          <pre className="text-foreground max-h-52 overflow-y-auto p-3 pr-12 font-mono text-xs leading-5 wrap-anywhere whitespace-pre-wrap">
            {prompt}
          </pre>
          <div className="absolute top-1.5 right-1.5">
            <CopyButton text={prompt} label="Copy instructions" />
          </div>
        </div>
      </Step>
    </ol>
  );
}
