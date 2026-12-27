"use client";

import { api } from "@pantry/backend/api";
import { chefHealth, type Chef, type ChefSigns } from "@pantry/backend/rules";
import { Button } from "@pantry/ui/components/button";
import { useAction, useMutation } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "../components/confirm-dialog";
import { describeError } from "../screens/form-error";
import { SettingsGroup } from "../screens/settings/parts";
import { dropFreshToken, freshToken, keepFreshToken } from "./fresh-tokens";
import { Health } from "./health";
import { SetupDialog } from "./setup-dialog";
import { useNow } from "./use-now";

/**
 * The chef's agent: whether it runs, and the way to its setup. A chef you just made opens the setup by itself,
 * because until its agent has checked in that's the one thing to do.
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
  const name = chef.displayName;
  const health = chefHealth(agent, now);
  const started = health !== "new";
  const [settingUp, setSettingUp] = useState(!started && secret !== null && !secret.shown);

  const ask = (what: "replace" | "disconnect") => {
    setAsked(what);
    setConfirming(what);
  };
  const showSetup = (open: boolean) => {
    setSettingUp(open);
    // It opened by itself once. Coming back to the page, it's a click away.
    if (!open && secret) keepFreshToken(chef._id, { ...secret, shown: true });
  };
  async function make() {
    setPending(true);
    try {
      const made = (await createToken({ chefId: chef._id })).token;
      const fresh = { token: made, renewed: true };
      keepFreshToken(chef._id, fresh);
      setSecret(fresh);
      setSettingUp(true);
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
      <div className="border-border bg-surface flex items-center gap-4 rounded-lg border p-4 max-sm:flex-col max-sm:items-start">
        <p className="text-text-secondary flex-1 text-sm text-pretty" role="status">
          {started ? (
            <Health name={name} agent={agent} now={now} />
          ) : agent.seenAt !== null ? (
            `The command runs, but ${name}'s agent hasn't checked in. Its terminal says why: often it has to sign in first.`
          ) : (
            `${name} needs an agent on your computer to do the work: Claude Code, Codex or Cursor. You start it with one command.`
          )}
        </p>
        {started || secret ? (
          <Button variant="secondary" onClick={() => showSetup(true)}>
            {started && health !== "running" ? "Start it again" : "Show setup"}
          </Button>
        ) : (
          <Button variant="secondary" disabled={pending} onClick={() => void make()}>
            {pending ? "Creating…" : `Set up ${name}`}
          </Button>
        )}
      </div>
      <SetupDialog
        open={settingUp}
        onOpenChange={showSetup}
        chef={chef}
        agent={agent}
        secret={secret}
        now={now}
      />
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
