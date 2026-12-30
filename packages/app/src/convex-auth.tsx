"use client";

import { ConvexProviderWithAuth, type ConvexReactClient } from "convex/react";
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
import { fetchTokenWithRetry, recoveryDelayMs } from "./convex-token";
import { verifyOneTimeTokenFromUrl, type CrossDomainAuthActions } from "./cross-domain";
import { presumedSession } from "./entry-state";
import type { LastVisit } from "./last-visit";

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
function useConvexAuthFromBetterAuth(authClient: PantryAuthClient, lastVisit: LastVisit) {
  const { data, isPending, error, refetch } = authClient.useSession();
  const signedOut = useSyncExternalStore(lastVisit.subscribe, lastVisit.signedOut);
  const sessionId = presumedSession({ data, isPending, error }, lastVisit.session(), signedOut);
  useEffect(() => {
    if (data) {
      lastVisit.confirm({
        id: data.session.id,
        expiresAt: new Date(data.session.expiresAt).getTime(),
        email: data.user.email,
      });
    } else if (!isPending && !error) {
      lastVisit.end();
    }
  }, [data, isPending, error, lastVisit]);

  // Signed out here or in another tab, while the server still has the session: tell it, until it has heard. Only
  // this asks for it, so it also happens after a reload, and when the tab it was clicked in is gone.
  const unfinished = data !== null && data.session.id === signedOut;
  useEffect(() => {
    if (!unfinished) return;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const attempt = async () => {
      const failed = await authClient.signOut().then(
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
  }, [unfinished, authClient]);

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
  const cache = useRef<{ sessionId: string; token: string } | null>(null);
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
      if (!forceRefreshToken && cached?.sessionId === sessionId) return cached.token;

      // Convex holds its connection until this returns, so don't keep retrying for a session that's gone.
      const token = await fetchTokenWithRetry(
        async () => {
          const result = await authClient.convex.token({ fetchOptions: { throw: false } });
          return result.data?.token ?? null;
        },
        { signal },
      );
      if (signal.aborted) return null;

      if (token) {
        cache.current = { sessionId, token };
        tokenFailures.current = 0;
        return token;
      }
      cache.current = null;
      tokenFailures.current += 1;
      if (recoveryTimer.current) clearTimeout(recoveryTimer.current);
      recoveryTimer.current = setTimeout(
        () => setRecoveryRound((round) => round + 1),
        recoveryDelayMs(tokenFailures.current),
      );
      return null;
    },
    // recoveryRound is intentionally a dependency: a new function identity re-runs Convex's setAuth.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [authClient, sessionId, recoveryRound],
  );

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
  client,
  authClient,
  lastVisit,
  crossDomain = false,
  children,
}: {
  client: ConvexReactClient;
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
        return useConvexAuthFromBetterAuth(authClient, lastVisit);
      },
    [authClient, lastVisit],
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
    <ConvexProviderWithAuth client={client} useAuth={useAuth}>
      {children}
    </ConvexProviderWithAuth>
  );
}
