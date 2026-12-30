"use client";

import { api } from "@pantry/backend/api";
import { useConvex, useConvexAuth, useQuery } from "convex/react";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { deriveEntryState, isAppPage, presumedSession, type EntryState } from "./entry-state";
import { routes, useNavigation } from "./navigation";
import { useAuthClient, useHeldQueries, useLastVisit } from "./providers";
import { LastVisitBoundary, StillConnecting } from "./screens/last-visit-guards";
import { LoadingScreen } from "./screens/loading";
import { OPENS_WITH, prewarmShell } from "./use-kept-query";

export type { EntryState } from "./entry-state";

/** Where the visitor stands: setup, signed out, signed in without access, or in. */
export function useEntryState(): EntryState {
  const auth = useConvexAuth();
  const status = useQuery(api.setup.status);
  return deriveEntryState(auth, status);
}

type Kind = EntryState["kind"];

const HOME_FOR: Record<Exclude<Kind, "loading">, string> = {
  "needs-secret": routes.setup,
  "needs-setup": routes.setup,
  "signed-out": routes.signIn,
  "not-member": routes.home,
  ready: routes.home,
};

/**
 * Renders children only in the states a route allows; otherwise sends the visitor to the right
 * place (for example a signed-in member who opens /sign-in goes home).
 *
 * The app's pages don't wait for the answer when this device has the last visit to open with: they
 * render as "ready" from that until the server has said so, or said otherwise.
 */
export function EntryGate({
  allow,
  children,
}: {
  allow: ReadonlyArray<Exclude<Kind, "loading">>;
  children: (state: EntryState) => ReactNode;
}) {
  const auth = useConvexAuth();
  const status = useQuery(api.setup.status);
  const answer = deriveEntryState(auth, status);
  const visit = useLastVisit();
  const hasLastVisit = useSyncExternalStore(visit.subscribe, () => visit.has(OPENS_WITH));
  // Asked here, not only through `auth`: the moment the session is gone or another one, this render has
  // to drop the page, so its queries are off before Convex is told and would run them signed out.
  const lastSession = visit.session();
  const signedOut = useSyncExternalStore(visit.subscribe, visit.signedOut);
  const sessionId = presumedSession(useAuthClient().useSession(), lastSession, signedOut);
  const appPage = isAppPage(allow);
  const fromLastVisit =
    answer.kind === "loading" && appPage && hasLastVisit && sessionId === lastSession?.id;
  const state: EntryState = fromLastVisit ? { kind: "ready" } : answer;
  const { navigate, pathname } = useNavigation();
  const allowed = state.kind !== "loading" && allow.includes(state.kind);
  const target = state.kind === "loading" || allowed ? null : HOME_FOR[state.kind];

  useEffect(() => {
    if (target) navigate(target, { replace: true });
  }, [target, navigate]);

  // Signed in, but without access (any more): what this device kept isn't theirs to see.
  const noAccess = answer.kind === "not-member" || answer.kind === "needs-setup";
  useEffect(() => {
    if (noAccess) visit.forget();
  }, [noAccess, visit]);

  const convex = useConvex();
  const held = useHeldQueries();
  // Per session: with another one, these stop and start again around the change, like the page's own.
  useEffect(() => {
    if (sessionId === null || !appPage) return;
    const stopPrewarming = prewarmShell(convex);
    return () => {
      stopPrewarming();
      held.stop();
    };
  }, [sessionId, appPage, convex, held]);

  const diagnostics = () => ({
    pathname,
    state: answer,
    redirectingTo: target,
    auth,
    status: status ?? "pending",
  });
  if (!allowed) return <LoadingScreen diagnostics={diagnostics} />;
  return (
    <LastVisitBoundary fromLastVisit={fromLastVisit} onError={visit.forget}>
      {children(state)}
      {fromLastVisit && <StillConnecting diagnostics={diagnostics} />}
    </LastVisitBoundary>
  );
}
