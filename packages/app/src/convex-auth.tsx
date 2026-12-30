"use client";

import { ConvexProviderWithAuth } from "convex/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { PantryAuthClient } from "./auth-client";
import { fetchTokenWithRetry, recoveryDelayMs, usableUntil } from "./convex-token";
import { verifyOneTimeTokenFromUrl, type CrossDomainAuthActions } from "./cross-domain";
import { presumedSession } from "./entry-state";
import type { LastVisit } from "./last-visit";
import type { LiveConvex } from "./live-connection";

async function askForToken(authClient: PantryAuthClient) {
  const result = await authClient.convex.token({ fetchOptions: { throw: false } });
  return result.data?.token ?? null;
}

/**
 * Convex ↔ Better Auth bridge (replaces @convex-dev/better-auth's ConvexBetterAuthProvider).
 *
 * Why our own: that provider shares one in-flight token promise across calls, so a single token
 * request that never settles poisons every later sign-in until the page reloads, and a failed
 * token refresh leaves Convex signed out while the Better Auth session is still valid. Here:
 * tokens are cached per session (never a pending promise), each fetch is bounded and retried, and
 * while a session exists without a working Convex token we keep re-trying with backoff.
 *
 * Someone who was signed in on this device before most likely still is, so the token is asked for at the
 * same time as the session instead of after it. If the session turns out to be gone, that's a sign-out.
 */
function useConvexAuthFromBetterAuth(
  live: LiveConvex,
  authClient: PantryAuthClient,
  lastVisit: LastVisit,
) {
  const { data, isPending, isRefetching, error, refetch } = authClient.useSession();
  const signedOut = useSyncExternalStore(lastVisit.subscribe, lastVisit.signedOut);
  const sessionId = presumedSession({ data, isPending, error }, lastVisit.session(), signedOut);
  useEffect(() => {
    // Only what the server has just said counts. While it's asked again, or when that fails, this is still the answer
    // from before, and somebody may have signed out or in since, in another tab.
    if (isRefetching || error) return;
    if (data) {
      lastVisit.confirm({
        id: data.session.id,
        expiresAt: new Date(data.session.expiresAt).getTime(),
        email: data.user.email,
      });
    } else if (!isPending) {
      lastVisit.end();
    }
  }, [data, isPending, isRefetching, error, lastVisit]);

  // Somebody signed in in another tab: ask who that is, so this one doesn't stay with the session from before.
  const started = useSyncExternalStore(lastVisit.subscribe, lastVisit.startedElsewhere);
  useEffect(() => {
    if (started !== null) void refetch();
  }, [started, refetch]);

  // Signed out here or in another tab, while the server still has the session: tell it, until it has heard. Only
  // this asks for it, so it also happens after a reload, and when the tab it was clicked in is gone. It says which
  // session it means: by the time it's heard somebody may have signed in again (auth.ts on the server).
  const unfinished = data !== null && signedOut.includes(data.session.id);
  useEffect(() => {
    if (!unfinished) return;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const attempt = async () => {
      const query = { session: signedOut.join(",") };
      const failed = await authClient.signOut({ fetchOptions: { query } }).then(
        (answer) => answer.error !== null,
        () => true,
      );
      if (failed && !stopped)
        timer = setTimeout(() => void attempt(), recoveryDelayMs((failures += 1)));
    };
    void attempt();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [unfinished, signedOut, authClient]);

  // Aborts when the session changes. A layout effect, so it's in place before Convex asks for a token
  // (in an effect of a child).
  const current = useRef<{ sessionId: string | null; signal: AbortSignal } | null>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    current.current = { sessionId, signal: controller.signal };
    return () => controller.abort();
  }, [sessionId]);

  // Loading only until the session has resolved once; later background refetches (focus, sign-in)
  // must not flip Convex back to "loading".
  const [settled, setSettled] = useState(false);
  if (!settled && !isPending) setSettled(true);

  // A failed session fetch (timeout, 5xx) would otherwise look like "signed out" until something
  // else triggers a refetch. Retry with backoff instead.
  const sessionFailures = useRef(0);
  useEffect(() => {
    if (!error || isPending) {
      if (!error) sessionFailures.current = 0;
      return;
    }
    sessionFailures.current += 1;
    const timer = setTimeout(() => void refetch(), recoveryDelayMs(sessionFailures.current));
    return () => clearTimeout(timer);
  }, [error, isPending, refetch]);

  // Bumping this hands Convex a new fetchAccessToken, which makes it set auth again.
  const [recoveryRound, setRecoveryRound] = useState(0);
  const tokenFailures = useRef(0);
  const cache = useRef<{ sessionId: string; token: string; until: number } | null>(null);
  const recoveryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (recoveryTimer.current) clearTimeout(recoveryTimer.current);
    },
    [],
  );

  const fetchAccessToken = useCallback(
    async ({ forceRefreshToken }: { forceRefreshToken: boolean }) => {
      if (!sessionId || current.current?.sessionId !== sessionId) return null;
      const { signal } = current.current;
      const cached = cache.current;
      if (!forceRefreshToken && cached?.sessionId === sessionId && Date.now() < cached.until)
        return cached.token;

      // Convex holds its connection until this returns, so don't keep retrying for a session that's gone.
      const token = await fetchTokenWithRetry(() => askForToken(authClient), { signal });
      if (signal.aborted) return null;

      if (token) {
        cache.current = { sessionId, token, until: usableUntil(token, Date.now()) };
        tokenFailures.current = 0;
        return token;
      }
      cache.current = null;
      tokenFailures.current += 1;
      if (recoveryTimer.current) clearTimeout(recoveryTimer.current);
      recoveryTimer.current = setTimeout(() => {
        // Unless it's back already: another round would sign out and in again under somebody's hands.
        if (!live.convex.isSignedIn) setRecoveryRound((round) => round + 1);
      }, recoveryDelayMs(tokenFailures.current));
      return null;
    },
    // recoveryRound is intentionally a dependency: a new function identity re-runs Convex's setAuth.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live, authClient, sessionId, recoveryRound],
  );

  // A tab that slept: with a token that has run out, get a new one before connecting. Only one try, and nothing is lost
  // when it fails: Convex then connects with the old one, is refused, and goes the usual way.
  const renewToken = useCallback(async () => {
    if (!sessionId || current.current?.sessionId !== sessionId) return false;
    const { signal } = current.current;
    const cached = cache.current;
    if (cached?.sessionId === sessionId && Date.now() < cached.until) return true;
    const token = await askForToken(authClient).catch(() => null);
    if (!token || signal.aborted) return false;
    cache.current = { sessionId, token, until: usableUntil(token, Date.now()) };
    return true;
  }, [authClient, sessionId]);
  useEffect(() => live.watch(renewToken), [live, renewToken]);

  return useMemo(
    () => ({
      isLoading: !settled && sessionId === null,
      isAuthenticated: sessionId !== null,
      fetchAccessToken,
    }),
    [settled, sessionId, fetchAccessToken],
  );
}

export function ConvexBetterAuth({
  live,
  authClient,
  lastVisit,
  crossDomain = false,
  children,
}: {
  live: LiveConvex;
  authClient: PantryAuthClient;
  lastVisit: LastVisit;
  /** The auth client was created with `crossDomain: true` (Mac app). */
  crossDomain?: boolean;
  children: ReactNode;
}) {
  // ConvexProviderWithAuth wants a stable hook; bind it to this auth client once.
  const useAuth = useMemo(
    () =>
      function useAuthForConvex() {
        return useConvexAuthFromBetterAuth(live, authClient, lastVisit);
      },
    [live, authClient, lastVisit],
  );

  // Cross-domain only: finish a redirect-based sign-in that came back with ?ott=.
  useEffect(() => {
    if (!crossDomain) return;
    void verifyOneTimeTokenFromUrl(
      authClient as unknown as CrossDomainAuthActions,
      window.location,
      window.history,
    );
  }, [authClient, crossDomain]);

  return (
    <ConvexProviderWithAuth client={live.convex} useAuth={useAuth}>
      {children}
    </ConvexProviderWithAuth>
  );
}
