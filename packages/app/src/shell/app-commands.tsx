"use client";

import type { Doc } from "@pantry/backend/dataModel";
import { openContextMenuAt } from "@pantry/ui/components/context-menu";
import { useSidebar } from "@pantry/ui/components/sidebar";
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import type { NewIssueRequest } from "../issues/new-issue";
import { NewIssueDialog } from "../issues/new-issue-dialog";
import { CommandPalette } from "../palette/command-palette";
import { parseFilters, slug } from "../issues/filters";
import { onDemand } from "../lib/on-demand";
import { usesChefs } from "../lib/people";
import { whenIdle } from "../lib/when-idle";
import { routes, useNavigation } from "../navigation";
import { useShortcut, useShortcutListener } from "../use-shortcuts";
import type { WorkspaceData } from "./app-shell";
import { lastSpace, rememberList, rememberSpace, spaceKeyFromPath } from "./locations";
import { ShortcutHelp } from "./shortcut-help";
import { modeOf, vocabulary, type Kind } from "../lib/vocabulary";

/*
 * Dialogs people open now and then, but that every page has room for: loaded once the browser is idle, or when
 * one is asked for before that.
 */
const chefDialog = onDemand("the new chef dialog", () =>
  import("../chefs/new-chef-dialog").then((module) => module.NewChefDialog),
);
const spaceDialog = onDemand("the new space dialog", () =>
  import("../components/new-space-dialog").then((module) => module.NewSpaceDialog),
);

const openWhenLoaded = (dialog: { load: () => Promise<unknown> }, open: () => void) =>
  dialog
    .load()
    .then(open, () =>
      toast.error("Couldn't load that. Check your connection, reload the page and try again."),
    );

export type AppCommands = {
  data: WorkspaceData;
  /** The space on screen, else the last one visited, else the first. */
  currentSpace: Doc<"spaces"> | undefined;
  openPalette: () => void;
  openHelp: () => void;
  newIssue: (request?: NewIssueRequest) => void;
  /** The new-space dialog, starting on `kind` (the sidebar's per-group "+"). */
  newSpace: (kind?: Kind) => void;
  /** The new-chef dialog, starting with the given space ticked. */
  newChef: (space?: Doc<"spaces">) => void;
  toggleSidebar: () => void;
};

const AppCommandsContext = createContext<AppCommands | null>(null);

export function useAppCommands(): AppCommands {
  const value = useContext(AppCommandsContext);
  if (!value) throw new Error("useAppCommands must be used inside <AppShell>");
  return value;
}

/**
 * What a new issue starts with, from where you are: on My issues it's yours; on a list or board filtered to
 * exactly one project it's in that project.
 */
function defaultsFor({
  pathname,
  search,
  data,
}: {
  pathname: string;
  search: string;
  data: WorkspaceData;
}): NewIssueRequest {
  if (pathname === routes.myIssues) return { assigneeId: data.me._id };
  const space = data.spaces.find((row) => row.key === spaceKeyFromPath(pathname));
  if (!space) return {};
  if (pathname !== routes.space(space.key) && pathname !== routes.board(space.key)) return {};
  const [only, ...more] = parseFilters(search).project;
  const project =
    only !== undefined && more.length === 0
      ? data.projects.find((row) => row.spaceId === space._id && slug(row.name) === only)
      : undefined;
  return project ? { projectId: project._id } : {};
}

/**
 * The shell's keyboard layer: binds the shortcut registry to the window, owns the dialogs any
 * screen can open (palette, `?` help, new issue) and handles the global shortcuts.
 */
export function AppCommandsProvider({
  data,
  children,
}: {
  data: WorkspaceData;
  children: ReactNode;
}) {
  useShortcutListener();
  const { pathname, search, currentPathname, currentSearch, navigate } = useNavigation();
  const { toggleSidebar } = useSidebar();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [creating, setCreating] = useState<NewIssueRequest | null>(null);
  const [creatingSpace, setCreatingSpace] = useState<{ kind?: Kind } | null>(null);
  const [creatingChef, setCreatingChef] = useState<{ space?: Doc<"spaces"> } | null>(null);

  // Going somewhere else, also with the browser's back button, closes what was open over the last page. The address
  // changes a moment before the new page is drawn: what someone opens in between is over the new one, and stays.
  const [page, setPage] = useState(pathname);
  const [openedOver, setOpenedOver] = useState(pathname);
  if (page !== pathname) {
    setPage(pathname);
    if (openedOver !== pathname) {
      setPaletteOpen(false);
      setHelpOpen(false);
      setCreating(null);
      setCreatingSpace(null);
      setCreatingChef(null);
    }
  }
  const opens = useCallback(
    (open: () => void) => {
      setOpenedOver(currentPathname());
      open();
    },
    [currentPathname],
  );

  const keyOnScreen = spaceKeyFromPath(pathname);
  useEffect(() => rememberSpace(keyOnScreen), [keyOnScreen]);
  useEffect(() => rememberList(pathname, search), [pathname, search]);
  const currentSpace =
    data.spaces.find((space) => space.key === keyOnScreen) ??
    data.spaces.find((space) => space.key === lastSpace()) ??
    data.spaces[0];

  const newIssue = useCallback(
    (request: NewIssueRequest = {}) => {
      if (!request.space && !currentSpace) {
        const words = vocabulary(modeOf(data.workspace));
        toast(`Add a ${words.one} first`, {
          description: `Issues live in ${words.many.toLowerCase()}. Add one from the sidebar.`,
        });
        return;
      }
      const from = { pathname: currentPathname(), search: currentSearch(), data };
      opens(() => setCreating(request.space ? request : { ...defaultsFor(from), ...request }));
    },
    [currentPathname, currentSearch, currentSpace, data, opens],
  );

  const goToSpace = (view: "list" | "board") => {
    if (!currentSpace) return false;
    const list = routes.space(currentSpace.key);
    const board = routes.board(currentSpace.key);
    // Between a space's list and board, the filters come along.
    const carry = pathname === list || pathname === board ? search : "";
    navigate((view === "list" ? list : board) + carry);
  };

  useShortcut("palette", "global", () => opens(() => setPaletteOpen(true)));
  useShortcut("search", "global", () => opens(() => setPaletteOpen(true)));
  useShortcut("help", "global", () => opens(() => setHelpOpen(true)));
  useShortcut("sidebar", "global", () => toggleSidebar());
  useShortcut("newIssue", "global", () => newIssue());
  useShortcut("goMyIssues", "global", () => navigate(routes.myIssues));
  useShortcut("goNeedsYou", "global", () => navigate(routes.needsYou));
  useShortcut("goSpace", "global", () => goToSpace("list"));
  useShortcut("goBoard", "global", () => goToSpace("board"));
  // Shift+F10: the right-click menu of whatever has focus (a row, a card, a sidebar item).
  useShortcut("contextMenu", "global", () => {
    const focused = document.activeElement;
    if (!focused || focused === document.body) return false;
    if (!openContextMenuAt(focused)) return false;
  });

  const value = useMemo<AppCommands>(
    () => ({
      data,
      currentSpace,
      openPalette: () => opens(() => setPaletteOpen(true)),
      openHelp: () => opens(() => setHelpOpen(true)),
      newIssue,
      newSpace: (kind?: Kind) =>
        void openWhenLoaded(spaceDialog, () => opens(() => setCreatingSpace({ kind }))),
      newChef: (space?: Doc<"spaces">) =>
        void openWhenLoaded(chefDialog, () => opens(() => setCreatingChef({ space }))),
      toggleSidebar,
    }),
    [data, currentSpace, newIssue, opens, toggleSidebar],
  );

  const NewSpaceDialog = spaceDialog.useIfLoaded();
  const NewChefDialog = chefDialog.useIfLoaded();
  const chefs = usesChefs(data);
  useEffect(
    () =>
      whenIdle(() => {
        spaceDialog.preload();
        if (chefs) chefDialog.preload();
      }),
    [chefs],
  );

  const space = creating?.space ?? currentSpace;
  return (
    <AppCommandsContext value={value}>
      {children}
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      {NewSpaceDialog &&
        createElement(NewSpaceDialog, {
          open: creatingSpace !== null,
          onOpenChange: (open) => !open && setCreatingSpace(null),
          mode: modeOf(data.workspace),
          kind: creatingSpace?.kind,
        })}
      {NewChefDialog &&
        createElement(NewChefDialog, {
          open: creatingChef !== null,
          onOpenChange: (open) => !open && setCreatingChef(null),
          data,
          space: creatingChef?.space ?? currentSpace,
        })}
      <ShortcutHelp open={helpOpen} onOpenChange={setHelpOpen} />
      {space && (
        <NewIssueDialog
          request={creating}
          onRequestChange={setCreating}
          data={data}
          space={space}
        />
      )}
    </AppCommandsContext>
  );
}
