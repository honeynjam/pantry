import { describe, expect, it } from "vitest";
import { routes, screenAt } from "./routes";

describe("screenAt", () => {
  it("knows every screen, and reads its keys", () => {
    expect(screenAt(routes.home)).toEqual({ screen: "home" });
    expect(screenAt(routes.myIssues)).toEqual({ screen: "my-issues" });
    expect(screenAt(routes.needsYou)).toEqual({ screen: "needs-you" });
    expect(screenAt(routes.chef("a/b"))).toEqual({ screen: "chef", chefId: "a/b" });
    expect(screenAt(routes.issue("PAN-42"))).toEqual({ screen: "issue", issueKey: "PAN-42" });
    expect(screenAt(routes.space("PAN"))).toEqual({ screen: "list", spaceKey: "PAN" });
    expect(screenAt(routes.board("PAN"))).toEqual({ screen: "board", spaceKey: "PAN" });
    expect(screenAt(routes.spaceSettings("PAN"))).toEqual({
      screen: "space-settings",
      spaceKey: "PAN",
    });
    expect(screenAt(routes.settings("labels"))).toEqual({ screen: "settings", section: "labels" });
  });

  it("leaves filters and anchors out of it", () => {
    expect(screenAt("/spaces/PAN/board?status=todo&group=project#top")).toEqual({
      screen: "board",
      spaceKey: "PAN",
    });
    expect(screenAt("/?x=1")).toEqual({ screen: "home" });
  });

  // The host's router has to take these: they have no shell around them, or don't exist.
  it.each([
    routes.signIn,
    routes.signUp,
    routes.setup,
    routes.welcome,
    routes.welcomeAgain,
    routes.oauthConsent,
    "/settings",
    "/spaces",
    "/issues",
    "/issues/PAN-1/more",
    "/spaces/PAN/other",
    "/spaces/PAN/board/more",
    "/issues/%E0%A4%A",
    "/api/instance",
    "/design",
    "/my-issues/",
    "//evil.example",
    "https://evil.example/my-issues",
  ])("is null for %s", (address) => {
    expect(screenAt(address)).toBeNull();
  });
});
