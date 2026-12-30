"use client";

import { ConvexReactClient } from "convex/react";
import { createContext, useContext, type ReactNode } from "react";
import { toast } from "sonner";
import { createPantryAuthClient, type PantryAuthClient } from "./auth-client";
import { ConvexBetterAuth } from "./convex-auth";
import { createLastVisit, deviceStorage, onDeviceStorage, type LastVisit } from "./last-visit";
import { createHeldQueries, type HeldQueries } from "./lib/held-queries";
import { forgetUnsent } from "./lib/unsent";

const AuthClientContext = createContext<PantryAuthClient | null>(null);

export function useAuthClient(): PantryAuthClient {
  const client = useContext(AuthClientContext);
  if (!client) throw new Error("useAuthClient must be used inside <PantryProviders>");
  return client;
}

const LastVisitContext = createContext<LastVisit | null>(null);

/** What this device keeps of the last visit (last-visit.ts). */
export function useLastVisit(): LastVisit {
  const visit = useContext(LastVisitContext);
  if (!visit) throw new Error("useLastVisit must be used inside <PantryProviders>");
  return visit;
}

const HeldQueriesContext = createContext<HeldQueries | null>(null);

/** Queries that stay live a while without a screen (lib/held-queries.ts). */
export function useHeldQueries(): HeldQueries {
  const held = useContext(HeldQueriesContext);
  if (!held) throw new Error("useHeldQueries must be used inside <PantryProviders>");
  return held;
}

/**
 * Signs out on this device: every open tab empties at once and goes to the sign-in page. The server hears of it
 * from convex-auth.tsx, which goes on asking if that fails.
 */
export function useSignOut(): () => void {
  return useLastVisit().signOut;
}

/**
 * One Convex client and one auth client per server, created outside React. Creating them in a
 * useState initializer is a render side effect: React can render a mounting tree several times
 * before it commits, and every attempt built new clients whose session stores fetched the session
 * at once (observed: ~1,600 session requests in a second).
 */
const clients = new Map<
  string,
  { convex: ConvexReactClient; auth: PantryAuthClient; lastVisit: LastVisit; held: HeldQueries }
>();

function getClients(convexUrl: string, authBaseUrl: string | undefined, crossDomain: boolean) {
  const key = `${convexUrl}|${authBaseUrl ?? ""}|${crossDomain ? "cross-domain" : "same-origin"}`;
  let entry = clients.get(key);
  if (!entry) {
    const convex = new ConvexReactClient(convexUrl);
    const lastVisit = createLastVisit({
      server: convexUrl,
      store: deviceStorage(),
      elsewhere: onDeviceStorage,
    });
    // Whichever tab somebody signs out in, what they typed here and didn't send goes too, and what's said about it.
    lastVisit.subscribe(() => {
      if (lastVisit.signedOut().length === 0) return;
      forgetUnsent();
      toast.dismiss();
    });
    entry = {
      convex,
      auth: createPantryAuthClient(authBaseUrl, { crossDomain }),
      lastVisit,
      held: createHeldQueries(convex),
    };
    clients.set(key, entry);
  }
  return entry;
}

/** Convex + Better Auth for every screen. Client-only: render it after mount. */
export function PantryProviders({
  convexUrl,
  authBaseUrl,
  crossDomain = false,
  children,
}: {
  convexUrl: string;
  authBaseUrl?: string;
  /** Mac app: talk to the `.convex.site` auth routes directly (see createPantryAuthClient). */
  crossDomain?: boolean;
  children: ReactNode;
}) {
  const { convex, auth, lastVisit, held } = getClients(convexUrl, authBaseUrl, crossDomain);
  return (
    <ConvexBetterAuth
      client={convex}
      authClient={auth}
      lastVisit={lastVisit}
      crossDomain={crossDomain}
    >
      <AuthClientContext value={auth}>
        <LastVisitContext value={lastVisit}>
          <HeldQueriesContext value={held}>{children}</HeldQueriesContext>
        </LastVisitContext>
      </AuthClientContext>
    </ConvexBetterAuth>
  );
}
