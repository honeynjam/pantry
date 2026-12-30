"use client";

import type { api } from "@pantry/backend/api";
import { brand } from "@pantry/backend/brand";
import { Button } from "@pantry/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@pantry/ui/components/dropdown-menu";
import {
  RailTooltip,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarInset,
  SidebarItem,
  SidebarItemToggle,
  SidebarNav,
  SidebarProvider,
  SidebarSection,
  SidebarSectionAction,
  SidebarSubNav,
  SidebarTrigger,
  SidebarWorkspace,
  useSidebar,
} from "@pantry/ui/components/sidebar";
import type { FunctionReturnType } from "convex/server";
import { Keycap } from "@pantry/ui/components/keycap";
import { ChefAvatar } from "@pantry/ui/components/pantry-avatar";
import { RollingNumber } from "@pantry/ui/components/rolling-number";
import {
  CircleUserRoundIcon,
  FileUpIcon,
  HouseIcon,
  InboxIcon,
  LoaderCircleIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  TagIcon,
  UsersRoundIcon,
} from "lucide-react";
import type { Doc } from "@pantry/backend/dataModel";
import type { Project } from "@pantry/backend/model";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useNeedsYouCount } from "../chefs/needs-you";
import { chefStatus } from "../chefs/status";
import { useNow } from "../chefs/use-now";
import { preloadMarkdownEditor } from "../components/markdown-editor";
import { SpaceIcon } from "../components/space-icon";
import { WorkspaceMark } from "../components/workspace-mark";
import { parseFilters, projectSearch, slug } from "../issues/filters";
import { useStable } from "../lib/stable";
import { activeChefs, usesChefs } from "../lib/people";
import { routes, useNavigation } from "../navigation";
import { LoadingScreen } from "../screens/loading";
import { AppCommandsProvider, useAppCommands } from "./app-commands";
import { groupSpaces, KIND_LABEL, modeOf, type Kind } from "../lib/vocabulary";
import { useFetchAhead } from "./fetch-ahead";
import { projectColor } from "./space-color";
import { SidebarContextMenu } from "./sidebar-menu";
import { UserMenu } from "./user-menu";
import { Editing } from "../issues/editing";
import { dropGoneSpaces, useKeptQuery, useKeptWorkspace } from "../use-kept-query";
import { useLastVisit } from "../providers";
import { whenIdle } from "../lib/when-idle";

export type WorkspaceData = FunctionReturnType<typeof api.workspace.current>;

const SIDEBAR_KEY = `${brand.name.toLowerCase()}-sidebar-open`;
const CHEFS_KEY = `${brand.name.toLowerCase()}-sidebar-chefs-open`;
const groupKey = (kind: Kind) => `${brand.name.toLowerCase()}-sidebar-${kind}-open`;

/** What's folded in the sidebar is remembered per device; open is the default. */
function readOpen(key: string): boolean {
  try {
    return localStorage.getItem(key) !== "false";
  } catch {
    return true;
  }
}
function saveOpen(key: string, open: boolean) {
  try {
    localStorage.setItem(key, String(open));
  } catch {
    // Storage can be unavailable; the choice still applies until the next page.
  }
}

/**
 * A space in the sidebar, with a disclosure that shows its projects (the current space starts open).
 * A project opens the space's list (or board, if that's on screen) filtered to it.
 */
function SpaceNavItem({ space, projects }: { space: Doc<"spaces">; projects: Project[] }) {
  const { pathname, search, Link } = useNavigation();
  const list = routes.space(space.key);
  const board = routes.board(space.key);
  const onSpace = pathname === list || pathname.startsWith(`${list}/`);
  const onView = pathname === list || pathname === board;
  const filtered = onView ? parseFilters(search).project : [];
  const activeProject = filtered.length === 1 ? filtered[0] : undefined;
  // What someone folds by hand counts until they enter or leave the space.
  const [toggled, setToggled] = useState<{ open: boolean; onSpace: boolean } | null>(null);
  const open = projects.length > 0 && (toggled?.onSpace === onSpace ? toggled.open : onSpace);

  return (
    <SidebarItem
      data-space-id={space._id}
      render={<Link href={list} />}
      icon={<SpaceIcon space={space} size="xs" />}
      label={space.name}
      meta={space.key}
      active={
        onSpace &&
        !(activeProject && projects.some((project) => slug(project.name) === activeProject))
      }
      action={
        projects.length > 0 ? (
          <SidebarItemToggle
            expanded={open}
            aria-label={open ? `Hide ${space.name}'s projects` : `Show ${space.name}'s projects`}
            onClick={() => setToggled({ open: !open, onSpace })}
          />
        ) : undefined
      }
    >
      {projects.length > 0 && (
        <SidebarSubNav open={open} aria-label={`${space.name} projects`}>
          {projects.map((project) => {
            const value = slug(project.name);
            return (
              <SidebarItem
                key={project._id}
                data-project-id={project._id}
                render={
                  <Link href={(pathname === board ? board : list) + projectSearch(project)} />
                }
                icon={
                  <span
                    className="size-2 rounded-[2px]"
                    style={{ background: projectColor(project) }}
                  />
                }
                label={project.name}
                active={activeProject === value}
              />
            );
          })}
        </SidebarSubNav>
      )}
    </SidebarItem>
  );
}

/** The workspace's name, with the settings people reach for most. */
function WorkspaceMenu({ data }: { data: WorkspaceData }) {
  const { navigate } = useNavigation();
  return (
    <DropdownMenu>
      <SidebarWorkspace
        mark={<WorkspaceMark name={data.workspace.name} iconUrl={data.workspace.iconUrl} />}
        name={data.workspace.name}
        render={<DropdownMenuTrigger />}
      />
      <DropdownMenuContent className="w-58">
        <DropdownMenuItem onClick={() => navigate(routes.settings("general"))}>
          <SettingsIcon />
          Workspace settings
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate(routes.settings("members"))}>
          <UsersRoundIcon />
          Members
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate(routes.settings("labels"))}>
          <TagIcon />
          Labels
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate(routes.settings("import-export"))}>
          <FileUpIcon />
          Import and export
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The one primary action in the shell. In the rail it's the plus alone. */
function NewIssueButton() {
  const { newIssue } = useAppCommands();
  const { open, isSheet } = useSidebar();
  const rail = !open && !isSheet;
  return (
    <RailTooltip label="New issue">
      <Button
        className="mb-3 w-full shrink-0 overflow-hidden px-0"
        aria-label="New issue"
        aria-keyshortcuts="c"
        onClick={() => newIssue()}
      >
        <PlusIcon />
        {!rail && <span>New issue</span>}
      </Button>
    </RailTooltip>
  );
}

/** The workspace's chefs and what each is doing. Not there with chefs off, or before the first one. */
function ChefsSection({ data }: { data: WorkspaceData }) {
  const { pathname, Link } = useNavigation();
  const { newChef } = useAppCommands();
  const chefs = usesChefs(data) ? activeChefs(data.members) : [];
  const activity = useKeptQuery("chefs", { skip: chefs.length === 0 });
  const now = useNow();
  if (chefs.length === 0) return null;
  return (
    <SidebarSection
      label="Chefs"
      defaultExpanded={readOpen(CHEFS_KEY)}
      onExpandedChange={(expanded) => saveOpen(CHEFS_KEY, expanded)}
      action={
        <SidebarSectionAction aria-label="New chef" title="New chef" onClick={() => newChef()}>
          <PlusIcon />
        </SidebarSectionAction>
      }
    >
      <SidebarNav aria-label="Chefs">
        {chefs.map((chef) => {
          const status = chefStatus(
            chef,
            activity?.find((row) => row.chefId === chef._id),
            now,
          );
          return (
            <SidebarItem
              key={chef._id}
              render={<Link href={routes.chef(chef._id)} />}
              icon={
                <ChefAvatar
                  seed={chef.displayName}
                  look={chef.chef.avatar}
                  mood={activity ? status.mood : undefined}
                  // Bigger than an icon, in an icon's place: the eyes have to be readable.
                  className="-m-1 size-6!"
                />
              }
              label={chef.displayName}
              meta={activity ? status.short : undefined}
              active={pathname === routes.chef(chef._id)}
            />
          );
        })}
      </SidebarNav>
    </SidebarSection>
  );
}

function AppSidebar({ data }: { data: WorkspaceData }) {
  const { pathname, search, Link } = useNavigation();
  const { openPalette, newSpace } = useAppCommands();
  const { setSheetOpen } = useSidebar();
  const mine = useKeptQuery("mine");
  const needsYou = useNeedsYouCount();
  // On a phone the sidebar is a sheet: going somewhere closes it.
  useEffect(() => setSheetOpen(false), [pathname, search, setSheetOpen]);
  return (
    <Sidebar>
      <WorkspaceMenu data={data} />
      <NewIssueButton />
      <SidebarContent>
        <SidebarNav aria-label="Main">
          <SidebarItem
            icon={<SearchIcon />}
            label="Search"
            meta={<Keycap keys="mod+k" />}
            aria-keyshortcuts="Meta+K Control+K"
            onClick={openPalette}
          />
          <SidebarItem
            render={<Link href={routes.home} />}
            icon={<HouseIcon />}
            label="Home"
            active={pathname === routes.home}
          />
          <SidebarItem
            render={<Link href={routes.myIssues} />}
            icon={<CircleUserRoundIcon />}
            label="My issues"
            meta={mine === undefined ? undefined : <RollingNumber value={mine.length} />}
            active={pathname === routes.myIssues}
          />
          <SidebarItem
            render={<Link href={routes.needsYou} />}
            icon={<InboxIcon />}
            label="Needs you"
            meta={needsYou ? <RollingNumber value={needsYou} /> : undefined}
            active={pathname === routes.needsYou}
          />
        </SidebarNav>
        <SidebarContextMenu data={data}>
          {groupSpaces(modeOf(data.workspace), data.spaces).map((group) => (
            <SidebarSection
              key={group.kind}
              label={group.heading}
              defaultExpanded={readOpen(groupKey(group.kind))}
              onExpandedChange={(expanded) => saveOpen(groupKey(group.kind), expanded)}
              action={
                <SidebarSectionAction
                  aria-label={`New ${KIND_LABEL[group.kind].one.toLowerCase()}`}
                  title={`New ${KIND_LABEL[group.kind].one.toLowerCase()}`}
                  onClick={() => newSpace(group.kind)}
                >
                  <PlusIcon />
                </SidebarSectionAction>
              }
            >
              <SidebarNav aria-label={group.heading}>
                {group.spaces.map((space) => (
                  <SpaceNavItem
                    key={space._id}
                    space={space}
                    projects={data.projects.filter((project) => project.spaceId === space._id)}
                  />
                ))}
              </SidebarNav>
            </SidebarSection>
          ))}
        </SidebarContextMenu>
        <ChefsSection data={data} />
      </SidebarContent>
      <SidebarFooter>
        <SidebarNav aria-label="Settings">
          <SidebarItem
            render={<Link href={routes.settings()} />}
            icon={<SettingsIcon />}
            label="Settings"
            active={pathname.startsWith("/settings")}
          />
        </SidebarNav>
        <UserMenu displayName={data.me.displayName} isOwner={data.me.role === "owner"} />
      </SidebarFooter>
    </Sidebar>
  );
}

/**
 * Right after a deploy that changed the data model, the server migrates the old rows (seconds;
 * `migrations:run`). Until it's done the screens would show half the data, so they wait here; the
 * page comes back by itself when the migration finishes (workspace.current is live).
 */
function Upgrading() {
  return (
    <div
      role="status"
      className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-16 text-center"
    >
      <LoaderCircleIcon
        className="text-muted-foreground size-5 animate-spin motion-reduce:animate-none"
        aria-hidden
      />
      <p className="text-foreground text-sm font-medium">Finishing an upgrade</p>
      <p className="text-muted-foreground max-w-sm text-sm">
        Your issues are being moved to the new spaces layout. This page comes back by itself in a
        moment.
      </p>
    </div>
  );
}

/** The page's title in the header: the one h1. */
export function PageTitle({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <>
      {icon}
      <h1 className="text-foreground min-w-0 truncate text-xl leading-7">{children}</h1>
    </>
  );
}

/** Someone who isn't through onboarding is sent there, so that's not a state to open the app with. */
const isOnboarded = (data: WorkspaceData) => data.me.onboardedAt !== undefined;

/**
 * After a move the keyboard goes on from the new page, not from the link in the sidebar or from a row that's gone.
 * Focus that's still in the page (the List and Board switch) stays there, and so does the cursor in a dialog that was
 * opened while the page was on its way.
 */
function useFocusOnMove(id: string): RefObject<HTMLElement | null> {
  const main = useRef<HTMLElement>(null);
  const last = useRef(id);
  useEffect(() => {
    if (last.current === id) return;
    last.current = id;
    const page = main.current;
    const focused = document.activeElement;
    if (!page || page.contains(focused)) return;
    if (focused?.closest("[data-slot=dialog-content][data-open]")) return;
    // Focusable only for now: otherwise a click between two things would focus the whole page.
    page.setAttribute("tabindex", "-1");
    page.focus({ preventScroll: true });
    const done = () => page.removeAttribute("tabindex");
    page.addEventListener("blur", done, { once: true });
    page.addEventListener("pointerdown", done, { once: true });
  }, [id]);
  return main;
}

/**
 * Sidebar and page frame: a quiet header (the page's title, what belongs to it, actions on the right) over the
 * page. The folded state is saved per device.
 */
export function AppShell({
  id,
  title,
  actions,
  children,
}: {
  /** Which screen it is. It starts at its top, and a new one gets the keyboard focus. */
  id: string;
  title: (data: WorkspaceData) => ReactNode;
  /** Right side of the header: view switch, people, page actions. */
  actions?: (data: WorkspaceData) => ReactNode;
  children: (data: WorkspaceData) => ReactNode;
}) {
  // Stable: a change to one space or member doesn't hand every screen new statuses, labels, members.
  const { data: workspace, live } = useKeptWorkspace(isOnboarded);
  const data = useStable(workspace);
  const visit = useLastVisit();
  const spaces = live ? data?.spaces : undefined;
  useEffect(() => {
    if (spaces) dropGoneSpaces(visit, spaces);
  }, [visit, spaces]);
  useFetchAhead(data);
  const [open, setOpen] = useState(() => readOpen(SIDEBAR_KEY));
  const { navigate } = useNavigation();
  // C opens the new-issue dialog from anywhere: have its editor ready by then.
  useEffect(() => whenIdle(preloadMarkdownEditor), []);
  // Members who haven't been through onboarding (new owners, new members, and everyone once after
  // the release that added it) go there first. The flag comes with workspace.current: no extra read.
  const needsOnboarding = data !== undefined && !isOnboarded(data);
  useEffect(() => {
    if (needsOnboarding) navigate(routes.welcome, { replace: true });
  }, [needsOnboarding, navigate]);
  const main = useFocusOnMove(id);
  if (data === undefined || needsOnboarding)
    return <LoadingScreen diagnostics={() => ({ waitingFor: "workspace.current" })} />;
  return (
    // Viewport-tall: lists, the board and settings scroll inside, so their sticky headers stay put and a
    // drag near the edge scrolls the list, not the page.
    <SidebarProvider
      className="h-svh"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        saveOpen(SIDEBAR_KEY, next);
      }}
    >
      {/* All of it may be from the last visit. A page with data of its own says again whether that is live. */}
      <Editing allowed={live}>
        <AppCommandsProvider data={data}>
          <AppSidebar data={data} />
          <SidebarInset ref={main} className="outline-none">
            <header className="px-page flex min-h-16 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 pt-3 pb-1.5">
              <SidebarTrigger />
              <div className="flex min-w-0 flex-1 items-center gap-2.5">{title(data)}</div>
              {actions && <div className="flex shrink-0 items-center gap-3">{actions(data)}</div>}
            </header>
            <div key={id} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              {data.upgrading ? <Upgrading /> : children(data)}
            </div>
          </SidebarInset>
        </AppCommandsProvider>
      </Editing>
    </SidebarProvider>
  );
}
