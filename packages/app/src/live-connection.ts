import { ConvexReactClient, type ConvexReactClientOptions } from "convex/react";

/**
 * After this long without a word, what's open is dead. Convex says something every 15 seconds, but not while one big
 * answer comes in over a slow line. So this is Convex's own limit, only by the clock.
 */
export const SILENT_MS = 60_000;

type SetAuth = Parameters<ConvexReactClient["setAuth"]>;

/** Convex's client, which can also be told to start signing in again with the token it would get now. */
class Client extends ConvexReactClient {
  /** Whether the server took the last token. */
  isSignedIn = false;
  private auth: SetAuth | null = null;
  private replacing = false;

  override setAuth(...[fetchToken, onChange, onRefreshChange]: SetAuth) {
    this.auth = [
      fetchToken,
      (isSignedIn) => {
        this.isSignedIn = isSignedIn;
        onChange?.(isSignedIn);
      },
      (isRefreshing) => {
        this.replacing = isRefreshing;
        onRefreshChange?.(isRefreshing);
      },
    ];
    super.setAuth(...this.auth);
  }

  override clearAuth() {
    this.auth = null;
    this.isSignedIn = false;
    super.clearAuth();
  }

  setAuthAgain() {
    // While Convex replaces a token the server refused, it has stopped its connection and starts it again itself.
    // Setting auth in between would leave it stopped.
    if (this.auth && !this.replacing) super.setAuth(...this.auth);
  }
}

/**
 * Convex tells the server the time when it connects, to learn how long a token still lasts. Its clock stands still
 * while the computer sleeps, so after a sleep a good token looked like it had run out: it was replaced at once, and
 * every query ran twice.
 */
function withRealTime(data: Parameters<WebSocket["send"]>[0]) {
  if (typeof data !== "string") return data;
  const message = JSON.parse(data) as { type: string; clientTs?: number };
  if (message.type !== "Connect" || message.clientTs === undefined) return data;
  return JSON.stringify({ ...message, clientTs: Date.now() });
}

/**
 * A Convex client that notices when its connection died while nobody looked.
 *
 * A computer that slept leaves a connection that looks open and is dead. Convex gives it up after 60 seconds without
 * a word, but its timer stood still during the sleep, so old data stayed on screen for up to a minute after waking.
 * `lookAgain` compares with the clock instead, and connects again at once.
 */
export function createLiveConvex(
  url: string,
  options: Omit<ConvexReactClientOptions, "webSocketConstructor"> = {},
  Socket: typeof WebSocket = WebSocket,
) {
  let open: WebSocket | null = null;
  let heardAt = 0;
  const LiveSocket = function (...args: ConstructorParameters<typeof WebSocket>) {
    const socket = new Socket(...args);
    open = socket;
    heardAt = Date.now();
    const send = socket.send.bind(socket);
    socket.send = (data) => {
      socket.send = send;
      send(withRealTime(data));
    };
    socket.addEventListener("message", () => {
      if (open === socket) heardAt = Date.now();
    });
    socket.addEventListener("close", () => {
      if (open === socket) open = null;
    });
    return socket;
  } as unknown as typeof WebSocket;
  const convex = new Client(url, {
    // One token per open instead of two, and every query runs once. Experimental in Convex: live-connection.test.ts
    // fails when it stops working.
    initialAuthTokenReuse: true,
    ...options,
    webSocketConstructor: LiveSocket,
  });

  /** What's open is dead, or Convex is waiting to connect again. */
  const isLost = () => open === null || Date.now() - heardAt >= SILENT_MS;

  /** Convex waits up to 16 seconds between two tries, unless it hears that the network is back. */
  const connectNow = () => window.dispatchEvent(new Event("online"));

  /** Hands Convex the end of a connection that would never end by itself. */
  function drop() {
    const dead = open;
    if (!dead) return;
    open = null;
    const { onclose } = dead;
    dead.onopen = dead.onmessage = dead.onerror = dead.onclose = null;
    dead.close();
    onclose?.call(dead, new CloseEvent("close", { code: 1001 }));
  }

  let looking = false;
  async function lookAgain(renewToken: () => Promise<boolean>) {
    if (looking || !convex.connectionState().hasEverConnected || !isLost()) return;
    looking = true;
    try {
      // First, because connecting with a token that has run out is refused, and then everything starts over.
      const renewed = await renewToken();
      // Meanwhile Convex may have connected by itself.
      if (!isLost()) return;
      drop();
      if (renewed) convex.setAuthAgain();
      connectNow();
    } finally {
      looking = false;
    }
  }

  return {
    convex,
    /**
     * Looks whether the connection is still alive whenever somebody may be looking again. `renewToken` gets a new
     * sign-in token if the old one has run out, and says whether there's a good one now.
     */
    watch(renewToken: () => Promise<boolean>) {
      const look = () => {
        // "online" comes when the network is back.
        if (document.visibilityState === "visible" && navigator.onLine) void lookAgain(renewToken);
      };
      // After this only a new word proves that what's open survived.
      const gone = () => {
        heardAt = 0;
      };
      document.addEventListener("visibilitychange", look);
      window.addEventListener("focus", look);
      window.addEventListener("pageshow", look);
      window.addEventListener("online", look);
      window.addEventListener("offline", gone);
      return () => {
        document.removeEventListener("visibilitychange", look);
        window.removeEventListener("focus", look);
        window.removeEventListener("pageshow", look);
        window.removeEventListener("online", look);
        window.removeEventListener("offline", gone);
      };
    },
  };
}

export type LiveConvex = ReturnType<typeof createLiveConvex>;
