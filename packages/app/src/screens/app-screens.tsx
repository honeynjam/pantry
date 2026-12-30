"use client";

import { Button } from "@pantry/ui/components/button";
import { UnplugIcon } from "lucide-react";
import { useEffect, useMemo, type ComponentType, type ReactNode } from "react";
import { EmptyState } from "../components/empty-state";
import { EntryGate } from "../entry";
import { onDemand } from "../lib/on-demand";
import { whenIdle } from "../lib/when-idle";
import { screenAt, useNavigation, type ScreenAddress, type ScreenName } from "../navigation";
import { AppShell, type WorkspaceData } from "../shell/app-shell";
import { useLastVisit } from "../providers";
import { copiesShownAt } from "../use-kept-query";
import { KeptCopyBoundary } from "./last-visit-guards";
import { NotMemberScreen } from "./not-member";
import type { Screen } from "./screen";

type Part<Name extends ScreenName> = ReturnType<typeof onDemand<Screen<Name>>>;

/** Every screen, by what `screenAt` calls it. A web page brings its own (`bringScreen`); the others load on demand. */
const SCREENS: { [Name in ScreenName]: Part<Name> } = {
  home: onDemand("Home", () => import("./home").then((module) => module.screen)),
  "my-issues": onDemand("My issues", () => import("./my-issues").then((module) => module.screen)),
  "needs-you": onDemand("Needs you", () => import("./needs-you").then((module) => module.screen)),
  chef: onDemand("the chef's page", () => import("./chef").then((module) => module.screen)),
  issue: onDemand("the issue", () => import("./issue").then((module) => module.screen)),
  list: onDemand("the list", () => import("./space").then((module) => module.screen)),
  board: onDemand("the board", () => import("./board").then((module) => module.screen)),
  "space-settings": onDemand("the space's settings", () =>
    import("./space-settings").then((module) => module.screen),
  ),
  settings: onDemand("Settings", () =>
    import("./settings/settings-page").then((module) => module.screen),
  ),
};

/** For a page that has a screen's code among its own files, so it's there for the first paint. */
export function bringScreen<Name extends ScreenName>(name: Name, screen: Screen<Name>) {
  (SCREENS[name] as Part<Name>).provide(screen);
}

/** What makes it another screen. Settings is one screen, whichever section it shows. */
const idOf = ({ screen, ...keys }: ScreenAddress) =>
  screen === "settings" ? screen : [screen, ...Object.values(keys)].join(":");

/**
 * The app inside its shell: the address says which screen it is, and only that changes on a move. The sidebar, the
 * header and the live data behind them stay as they are. Nothing is asked of the web server.
 *
 * `children` is the host's page, if it has one. It shows nothing itself, but it comes first, so that a screen it
 * brings is there when this looks.
 */
export function AppScreens({ children }: { children?: ReactNode }) {
  const { pathname } = useNavigation();
  const at = useMemo(() => screenAt(pathname), [pathname]);
  return (
    <>
      {children}
      {at && (
        <EntryGate allow={["ready", "not-member"]}>
          {(state) => (state.kind === "not-member" ? <NotMemberScreen /> : <Shown at={at} />)}
        </EntryGate>
      )}
    </>
  );
}

function Shown({ at }: { at: ScreenAddress }) {
  // The table keeps each name with its own keys; from here on it's just the one on screen.
  const part = SCREENS[at.screen] as unknown as Part<"home">;
  const screen = part.useLoaded() as {
    Title: ComponentType<{ data: WorkspaceData; at: ScreenAddress }>;
    Actions?: ComponentType<{ data: WorkspaceData; at: ScreenAddress }>;
    Body: ComponentType<{ data: WorkspaceData; at: ScreenAddress }>;
  } | null;
  const failed = part.useFailed();
  const id = idOf(at);
  const visit = useLastVisit();
  // The rest, once this one is there and the browser has nothing better to do: then every move is instant.
  useEffect(() => whenIdle(() => Object.values(SCREENS).forEach((other) => other.preload())), []);
  // The header and the page each start again by themselves.
  const guarded = (data: WorkspaceData, part: ReactNode) => (
    <KeptCopyBoundary key={id} copies={copiesShownAt(at, data.spaces)} visit={visit}>
      {part}
    </KeptCopyBoundary>
  );
  return (
    <AppShell
      id={id}
      title={(data) => screen && guarded(data, <screen.Title data={data} at={at} />)}
      actions={
        screen?.Actions && ((data) => screen.Actions && <screen.Actions data={data} at={at} />)
      }
    >
      {(data) =>
        screen ? (
          guarded(data, <screen.Body data={data} at={at} />)
        ) : failed ? (
          <EmptyState
            icon={<UnplugIcon />}
            title="This page didn't load"
            description="Check your connection and try again."
          >
            <Button variant="secondary" onClick={() => void part.load().catch(() => {})}>
              Try again
            </Button>
          </EmptyState>
        ) : null
      }
    </AppShell>
  );
}
