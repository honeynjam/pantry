// Plain module (no "use client"): server components import it through `@pantry/app/routes`.
// Values imported from the package root are client references on the server and can't be called.

export const SETTINGS_SECTIONS = [
  "general",
  "members",
  "chefs",
  "spaces",
  "labels",
  "statuses",
  "import-export",
  "tokens",
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export const routes = {
  home: "/",
  signIn: "/sign-in",
  signUp: "/sign-up",
  setup: "/setup",
  myIssues: "/my-issues",
  /** What waits on me: questions, reviews and stuck chefs, across spaces. */
  needsYou: "/needs-you",
  chef: (id: string) => `/chefs/${encodeURIComponent(id)}`,
  /** Onboarding. `again` walks the steps with the current values (Workspace settings, user menu). */
  welcome: "/welcome",
  welcomeAgain: "/welcome?again=1",
  space: (key: string) => `/spaces/${encodeURIComponent(key)}`,
  board: (key: string) => `/spaces/${encodeURIComponent(key)}/board`,
  spaceSettings: (key: string) => `/spaces/${encodeURIComponent(key)}/settings`,
  issue: (key: string) => `/issues/${encodeURIComponent(key)}`,
  settings: (section: SettingsSection = "members") => `/settings/${section}`,
  /** The MCP OAuth consent screen; /api/oauth/authorize sends people here. */
  oauthConsent: "/oauth/consent",
} as const;

/** The app's screens: what's inside the sidebar and header, and what each one reads from its address. */
type ScreenKeys = {
  home: object;
  "my-issues": object;
  "needs-you": object;
  chef: { chefId: string };
  issue: { issueKey: string };
  list: { spaceKey: string };
  board: { spaceKey: string };
  "space-settings": { spaceKey: string };
  settings: { section: string };
};
export type ScreenName = keyof ScreenKeys;
export type ScreenAddress<Name extends ScreenName = ScreenName> = {
  [N in Name]: { screen: N } & ScreenKeys[N];
}[Name];

/**
 * The screen an address shows, or null for pages that stand on their own (sign-in, setup, onboarding, the consent
 * screen) and for addresses that don't exist. Moves between two screens stay inside the app; every other move is the
 * host's.
 */
export function screenAt(address: string): ScreenAddress | null {
  const [, area = "", id, view, ...more] = address.replace(/[?#].*$/, "").split("/");
  if (more.length > 0) return null;
  if (id === undefined) {
    if (area === "") return { screen: "home" };
    if (area === "my-issues" || area === "needs-you") return { screen: area };
    return null;
  }
  let key: string;
  try {
    key = decodeURIComponent(id);
  } catch {
    return null;
  }
  if (key === "") return null;
  if (area === "spaces") {
    if (view === undefined) return { screen: "list", spaceKey: key };
    if (view === "board") return { screen: "board", spaceKey: key };
    if (view === "settings") return { screen: "space-settings", spaceKey: key };
    return null;
  }
  if (view !== undefined) return null;
  if (area === "issues") return { screen: "issue", issueKey: key };
  if (area === "chefs") return { screen: "chef", chefId: key };
  if (area === "settings") return { screen: "settings", section: key };
  return null;
}
