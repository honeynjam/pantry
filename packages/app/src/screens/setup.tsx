"use client";

import { api } from "@pantry/backend/api";
import { brand } from "@pantry/backend/brand";
import { Button } from "@pantry/ui/components/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@pantry/ui/components/field";
import { Input } from "@pantry/ui/components/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@pantry/ui/components/input-group";
import { useAction, useMutation } from "convex/react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { WorkspaceMark } from "../components/workspace-mark";
import { EntryGate, type EntryState } from "../entry";
import { useAuthClient } from "../providers";
import { AuthLayout, QUIET_LINK } from "./auth-layout";
import { describeError, FormError } from "./form-error";
import { SlowHint } from "./slow-hint";

/** First run: fix a missing secret, then create the owner account and the workspace. */
export function SetupPage() {
  return (
    <EntryGate allow={["needs-secret", "needs-setup"]}>
      {(state) =>
        state.kind === "needs-setup" ? <CreateWorkspace state={state} /> : <MissingSecret />
      }
    </EntryGate>
  );
}

function randomSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes));
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      aria-label={copied ? "Copied" : label}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </Button>
  );
}

/** Shown while the Convex deployment has no BETTER_AUTH_SECRET (the deploy key couldn't set it). */
function MissingSecret() {
  const [secret] = useState(randomSecret);
  const command = `npx convex env set BETTER_AUTH_SECRET '${secret}'`;
  return (
    <AuthLayout
      wide
      title="One more step"
      description="This server's Convex deployment has no BETTER_AUTH_SECRET yet, so nobody can sign in. Set it once; it survives redeploys."
    >
      <div className="flex flex-col gap-4 text-sm">
        <div className="flex flex-col gap-1.5">
          <span className="text-foreground font-medium">
            Run this in the repo, from packages/backend
          </span>
          <div className="bg-surface-muted flex items-start gap-1 rounded-md p-1.5 pl-3">
            <code className="text-foreground min-w-0 flex-1 py-1 font-mono text-xs leading-5 break-all">
              {command}
            </code>
            <CopyButton text={command} label="Copy command" />
          </div>
          <span className="text-muted-foreground text-xs">
            Add <code className="font-mono">--prod</code> for a deployed instance. The value was
            generated in your browser and isn&apos;t stored anywhere.
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-foreground font-medium">Or in the Convex dashboard</span>
          <span className="text-muted-foreground">
            Settings → Environment Variables → add{" "}
            <code className="text-foreground font-mono">BETTER_AUTH_SECRET</code> with the value
            above.
          </span>
        </div>
        <Button type="button" variant="secondary" onClick={() => window.location.reload()}>
          I&apos;ve set it, check again
        </Button>
      </div>
    </AuthLayout>
  );
}

/**
 * Workspace details wait here between sign-up and the moment Convex sees the new session. Module
 * scope (not a ref) because the entry gate briefly shows its loading screen during that hand-off,
 * which unmounts the form.
 */
let queuedWorkspace: { workspaceName: string; displayName?: string; iconUrl?: string } | null =
  null;

type Suggestion = { domain: string; name: string; iconUrl: string | null };

/**
 * For a work address (you@acme.com), the name and icon of acme.com, read once by the backend. It
 * fills the workspace name only while the owner hasn't typed one, and the icon goes with it unless
 * they remove it. Personal mail and failures suggest nothing.
 */
function useWorkspaceSuggestion() {
  const suggest = useAction(api.setup.suggestWorkspace);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const asked = useRef<string | null>(null);
  const ask = useCallback(
    (email: string) => {
      const value = email.trim().toLowerCase();
      if (!value.includes("@") || asked.current === value) return;
      asked.current = value;
      suggest({ email: value })
        .then((result) => {
          if (asked.current === value) setSuggestion(result);
        })
        .catch(() => {
          if (asked.current === value) setSuggestion(null);
        });
    },
    [suggest],
  );
  return { suggestion, ask };
}

function CreateWorkspace({ state }: { state: Extract<EntryState, { kind: "needs-setup" }> }) {
  const authClient = useAuthClient();
  const session = authClient.useSession();
  const createWorkspace = useMutation(api.setup.createWorkspace);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { suggestion, ask } = useWorkspaceSuggestion();
  const [workspaceName, setWorkspaceName] = useState("");
  const [nameTyped, setNameTyped] = useState(false);
  const [iconRemoved, setIconRemoved] = useState(false);
  const signedInEmail = state.signedIn ? session.data?.user.email : undefined;

  useEffect(() => {
    if (signedInEmail) ask(signedInEmail);
  }, [signedInEmail, ask]);

  // A new suggestion fills the name until the owner types their own, and brings its icon back.
  const [shown, setShown] = useState<Suggestion | null>(null);
  if (suggestion !== shown) {
    setShown(suggestion);
    setIconRemoved(false);
    if (!nameTyped) setWorkspaceName(suggestion?.name ?? "");
  }
  const iconUrl =
    suggestion?.iconUrl && !iconRemoved && workspaceName.trim() ? suggestion.iconUrl : undefined;
  useEffect(() => {
    if (!state.signedIn || !queuedWorkspace) return;
    const args = queuedWorkspace;
    queuedWorkspace = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reflects the queued request after remount
    setPending(true);
    createWorkspace(args).catch((err: unknown) => {
      setPending(false);
      setError(describeError(err, "Couldn't create the workspace. Try again."));
    });
    // On success the entry gate moves on to the workspace.
  }, [state.signedIn, createWorkspace]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const name = workspaceName.trim();
    const workspace = { workspaceName: name, ...(iconUrl ? { iconUrl } : {}) };
    setPending(true);
    setError(null);

    if (state.signedIn) {
      try {
        await createWorkspace(workspace);
      } catch (err) {
        setPending(false);
        setError(describeError(err, "Couldn't create the workspace. Try again."));
      }
      return;
    }

    const displayName = String(form.get("name")).trim();
    queuedWorkspace = { ...workspace, displayName };
    const { error } = await authClient.signUp.email({
      name: displayName,
      email: String(form.get("email")).trim(),
      password: String(form.get("password")),
    });
    if (error) {
      queuedWorkspace = null;
      setPending(false);
      setError(describeError(error, "Couldn't create your account. Try again."));
    }
  }

  return (
    <AuthLayout
      wide
      title={`Set up ${brand.name}`}
      description="You're the first person here, so you'll own this workspace. After this, people join by invite only."
    >
      <form onSubmit={onSubmit}>
        <FieldGroup className="gap-4">
          {!state.signedIn && (
            <>
              <Field>
                <FieldLabel htmlFor="setup-name">Your name</FieldLabel>
                <Input id="setup-name" name="name" autoComplete="name" required autoFocus />
              </Field>
              <Field>
                <FieldLabel htmlFor="setup-email">Email</FieldLabel>
                <Input
                  id="setup-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  onBlur={(event) => ask(event.currentTarget.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="setup-password">Password</FieldLabel>
                <Input
                  id="setup-password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
                <FieldDescription>At least 8 characters.</FieldDescription>
              </Field>
            </>
          )}
          <Field>
            <FieldLabel htmlFor="setup-workspace">Workspace name</FieldLabel>
            <InputGroup>
              {iconUrl && (
                <InputGroupAddon>
                  <WorkspaceMark name={workspaceName} iconUrl={iconUrl} size="sm" />
                </InputGroupAddon>
              )}
              <InputGroupInput
                id="setup-workspace"
                name="workspace"
                placeholder="e.g. Home"
                autoFocus={state.signedIn}
                value={workspaceName}
                onChange={(event) => {
                  setWorkspaceName(event.target.value);
                  setNameTyped(true);
                }}
              />
            </InputGroup>
            <FieldDescription>
              {suggestion && workspaceName.trim() ? (
                <>
                  From {suggestion.domain}
                  {iconUrl ? ", with its icon" : ""}. Change it if you like.
                  {iconUrl && (
                    <>
                      {" "}
                      <button
                        type="button"
                        className={QUIET_LINK}
                        onClick={() => setIconRemoved(true)}
                      >
                        Remove icon
                      </button>
                    </>
                  )}
                </>
              ) : (
                "Optional. Next, a few quick questions to set it up for how you work."
              )}
            </FieldDescription>
          </Field>
          <FormError message={error} />
          <Button type="submit" size="lg" disabled={pending} className="w-full">
            {pending ? "Creating workspace…" : "Create workspace"}
          </Button>
          <SlowHint pending={pending} />
        </FieldGroup>
      </form>
    </AuthLayout>
  );
}
