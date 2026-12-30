import { describe, expect, it } from "vitest";
import { deriveEntryState, isAppPage, presumedSession, type SetupStatus } from "./entry-state";

const auth = (isAuthenticated: boolean, isLoading = false) => ({ isAuthenticated, isLoading });
const status = (s: Partial<SetupStatus>): SetupStatus => ({
  needsSetup: false,
  needsSecret: false,
  signedIn: false,
  isMember: false,
  ...s,
});

describe("deriveEntryState", () => {
  it("waits for auth and for the status query", () => {
    expect(deriveEntryState(auth(false, true), undefined)).toEqual({
      kind: "loading",
      reason: "auth",
    });
    expect(deriveEntryState(auth(false), undefined)).toEqual({ kind: "loading", reason: "status" });
  });

  it("shows the secret fix before anything else, even while auth is loading", () => {
    expect(
      deriveEntryState(auth(false, true), status({ needsSecret: true, needsSetup: true })),
    ).toEqual({
      kind: "needs-secret",
    });
  });

  it("covers first-run setup, signed out and signed in", () => {
    expect(deriveEntryState(auth(false), status({ needsSetup: true }))).toEqual({
      kind: "needs-setup",
      signedIn: false,
    });
    expect(deriveEntryState(auth(true), status({ needsSetup: true, signedIn: true }))).toEqual({
      kind: "needs-setup",
      signedIn: true,
    });
  });

  describe("transitions where the status result lags the client's auth", () => {
    it("sign-up/sign-in: client authenticated, status still from before → loading, then settles", () => {
      expect(deriveEntryState(auth(true), status({ needsSetup: true, signedIn: false }))).toEqual({
        kind: "loading",
        reason: "auth-status-mismatch",
      });
      expect(
        deriveEntryState(auth(true), status({ needsSetup: true, signedIn: true })),
      ).toMatchObject({
        kind: "needs-setup",
      });
    });

    it("workspace created: needsSetup flips with isMember in one result → ready", () => {
      expect(
        deriveEntryState(auth(true), status({ needsSetup: false, signedIn: true, isMember: true })),
      ).toEqual({ kind: "ready" });
    });

    it("sign-out: client signed out, status still says signed in → loading, then signed-out", () => {
      expect(
        deriveEntryState(auth(false), status({ signedIn: true, isMember: true })),
      ).toMatchObject({
        kind: "loading",
      });
      expect(deriveEntryState(auth(false), status({ signedIn: false }))).toEqual({
        kind: "signed-out",
      });
    });

    it("Convex auth failed while a session exists: both report signed out → signed-out, not loading", () => {
      expect(deriveEntryState(auth(false), status({ signedIn: false }))).toEqual({
        kind: "signed-out",
      });
    });
  });

  it("tells members from signed-in strangers", () => {
    expect(deriveEntryState(auth(true), status({ signedIn: true, isMember: false }))).toEqual({
      kind: "not-member",
    });
    expect(deriveEntryState(auth(true), status({ signedIn: true, isMember: true }))).toEqual({
      kind: "ready",
    });
  });
});

describe("isAppPage", () => {
  it("is every page that needs a member, but none that also serves signed-out visitors", () => {
    expect(isAppPage(["ready", "not-member"])).toBe(true);
    expect(isAppPage(["ready"])).toBe(true);
    expect(isAppPage(["signed-out", "not-member", "ready"])).toBe(false);
    expect(isAppPage(["signed-out"])).toBe(false);
  });
});

describe("presumedSession", () => {
  const last = { id: "last" };
  const waiting = { data: null, isPending: true, error: null };

  it("is the last visit's until the server answers", () => {
    expect(presumedSession(waiting, last, [])).toBe("last");
    expect(presumedSession(waiting, null, [])).toBeNull();
  });

  it("is the server's once it has answered", () => {
    const answered = { ...waiting, isPending: false };
    expect(presumedSession({ ...answered, data: { session: { id: "new" } } }, last, [])).toBe(
      "new",
    );
    expect(presumedSession(answered, last, [])).toBeNull();
  });

  it("is nobody's after signing out here, also while the server still has it", () => {
    const stillThere = { data: { session: { id: "last" } }, isPending: false, error: null };
    expect(presumedSession(stillThere, null, ["one before", "last"])).toBeNull();
    expect(presumedSession(stillThere, null, ["one before"])).toBe("last");
  });

  it("doesn't take a failed request for a sign-out", () => {
    const failed = { data: null, isPending: false, error: new Error("503") };
    expect(presumedSession(failed, last, [])).toBe("last");
  });
});
