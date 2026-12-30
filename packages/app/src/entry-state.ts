/**
 * Where a visitor stands, derived from Convex's auth state and the public `setup.status` query.
 * Pure so the transitions (sign-up, sign-in, sign-out, setup) are unit tested.
 */

export type SetupStatus = {
  needsSetup: boolean;
  needsSecret: boolean;
  signedIn: boolean;
  isMember: boolean;
};

export type EntryState =
  | { kind: "loading"; reason: "auth" | "status" | "auth-status-mismatch" }
  | { kind: "needs-secret" }
  | { kind: "needs-setup"; signedIn: boolean }
  | { kind: "signed-out" }
  | { kind: "not-member" }
  | { kind: "ready" };

export function deriveEntryState(
  auth: { isLoading: boolean; isAuthenticated: boolean },
  status: SetupStatus | undefined,
): EntryState {
  // A missing secret blocks everything, whatever the auth state.
  if (status?.needsSecret) return { kind: "needs-secret" };
  if (auth.isLoading) return { kind: "loading", reason: "auth" };
  if (status === undefined) return { kind: "loading", reason: "status" };
  // setup.status re-runs on the server after sign-in/out; for a moment the result can describe the
  // previous identity. Wait for it rather than acting on a stale answer (the loading screen's
  // safety net covers the case where it never catches up).
  if (status.signedIn !== auth.isAuthenticated)
    return { kind: "loading", reason: "auth-status-mismatch" };
  if (status.needsSetup) return { kind: "needs-setup", signedIn: auth.isAuthenticated };
  if (!auth.isAuthenticated) return { kind: "signed-out" };
  if (!status.isMember) return { kind: "not-member" };
  return { kind: "ready" };
}

/**
 * Whether a route is one of the app's own pages, which can open from what this device kept of the last
 * visit while the answer is on its way. One that also serves signed-out visitors (approving an app's
 * access) isn't: it has to know who is there first.
 */
export function isAppPage(allow: ReadonlyArray<EntryState["kind"]>): boolean {
  return allow.includes("ready") && !allow.includes("signed-out");
}

/**
 * The session the page may count on, or null. Until the server has said who is signed in, that's the one
 * from the last visit; a request that failed isn't an answer. One that was signed out on this device
 * (`signedOut`) is over, also while the server still has it.
 */
export function presumedSession(
  auth: { data: { session: { id: string } } | null; isPending: boolean; error: unknown },
  last: { id: string } | null,
  signedOut: readonly string[],
): string | null {
  if (auth.data) return signedOut.includes(auth.data.session.id) ? null : auth.data.session.id;
  return auth.isPending || auth.error ? (last?.id ?? null) : null;
}
