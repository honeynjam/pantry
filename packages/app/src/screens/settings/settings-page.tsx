"use client";

import { cn } from "@pantry/ui/lib/utils";
import { motion, spring, useMotionTransition } from "@pantry/ui/lib/motion";
import {
  ArrowDownUpIcon,
  ChefHatIcon,
  CircleDashedIcon,
  FolderIcon,
  KeyRoundIcon,
  SlidersHorizontalIcon,
  TagIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { EditControls } from "../../issues/editing";
import { useDocumentTitle } from "../../lib/document-title";
import { routes, useNavigation, type ScreenAddress, type SettingsSection } from "../../navigation";
import { PageTitle, type WorkspaceData } from "../../shell/app-shell";
import type { Screen } from "../screen";
import { usesChefs } from "../../lib/people";
import { modeOf, vocabulary } from "../../lib/vocabulary";
import { ChefsSettings } from "./chefs";
import { GeneralSettings } from "./general";
import { ImportExportSettings } from "./import-export";
import { LabelsSettings } from "./labels";
import { MembersSettings } from "./members";
import { SpacesSettings } from "./spaces";
import { StatusesSettings } from "./statuses";
import { TokensSettings } from "./tokens";

type SectionDef = {
  id: SettingsSection;
  /** Spaces are "Products", "Clients" or both, by the workspace's mode. */
  label: string | ((data: WorkspaceData) => string);
  icon: LucideIcon;
  group: "Workspace" | "Account";
  /** Left out of the menu when this says no (the page still opens from a link). */
  shown?: (data: WorkspaceData) => boolean;
  render: (data: WorkspaceData) => ReactNode;
};

const SECTIONS: SectionDef[] = [
  {
    id: "general",
    label: "General",
    icon: SlidersHorizontalIcon,
    group: "Workspace",
    render: (data) => (
      <EditControls>
        <GeneralSettings data={data} />
      </EditControls>
    ),
  },
  {
    id: "members",
    label: "Members",
    icon: UsersIcon,
    group: "Workspace",
    render: (data) => <MembersSettings data={data} />,
  },
  {
    id: "chefs",
    label: "Chefs",
    icon: ChefHatIcon,
    group: "Workspace",
    shown: usesChefs,
    render: (data) => <ChefsSettings data={data} />,
  },
  {
    id: "spaces",
    label: (data) => vocabulary(modeOf(data.workspace)).many,
    icon: FolderIcon,
    group: "Workspace",
    render: (data) => <SpacesSettings data={data} />,
  },
  {
    id: "labels",
    label: "Labels",
    icon: TagIcon,
    group: "Workspace",
    render: (data) => (
      <EditControls>
        <LabelsSettings data={data} />
      </EditControls>
    ),
  },
  {
    id: "statuses",
    label: "Statuses",
    icon: CircleDashedIcon,
    group: "Workspace",
    render: (data) => (
      <EditControls>
        <StatusesSettings data={data} />
      </EditControls>
    ),
  },
  {
    id: "import-export",
    label: "Import and export",
    icon: ArrowDownUpIcon,
    group: "Workspace",
    render: (data) => <ImportExportSettings data={data} />,
  },
  {
    id: "tokens",
    label: "API tokens",
    icon: KeyRoundIcon,
    group: "Account",
    render: () => <TokensSettings />,
  },
];

const GROUPS = ["Workspace", "Account"] as const;

/**
 * Workspace settings (members and invites, chefs, spaces, labels, statuses, import and export) and my API
 * tokens (spec §4, §6).
 */
export const screen: Screen<"settings"> = {
  Title: function SettingsTitle({ data, at }) {
    const section = sectionOf(at);
    useDocumentTitle(section ? `${labelOf(section, data)} settings` : "Settings");
    return <PageTitle>Settings</PageTitle>;
  },
  Body: ({ data, at }) => {
    const current = sectionOf(at);
    return (
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <SettingsNav active={current?.id} data={data} />
        {/* A section starts at its top, not where the last one was. */}
        <div
          key={at.section}
          className="px-page flex min-w-0 flex-1 overflow-y-auto pt-2 pb-16 md:pl-10"
        >
          {current ? (
            current.render(data)
          ) : (
            <p className="text-muted-foreground text-sm">
              There&apos;s no settings page called “{at.section}”.
            </p>
          )}
        </div>
      </div>
    );
  },
};

const sectionOf = (at: ScreenAddress<"settings">) =>
  SECTIONS.find((item) => item.id === at.section);

const labelOf = (item: SectionDef, data: WorkspaceData) =>
  typeof item.label === "string" ? item.label : item.label(data);

function SettingsNav({
  active,
  data,
}: {
  active: SettingsSection | undefined;
  data: WorkspaceData;
}) {
  const nav = useRef<HTMLElement>(null);

  // On a phone the sections scroll sideways: bring the current one into view, without moving the page.
  useEffect(() => {
    const row = nav.current;
    const link = row?.querySelector<HTMLElement>("[aria-current=page]");
    if (!row || !link || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2;
  }, [active]);

  return (
    <nav
      ref={nav}
      aria-label="Settings"
      className="no-scrollbar relative flex shrink-0 gap-0.5 overflow-x-auto px-[calc(var(--page-gutter)-0.75rem)] pb-3 md:w-56 md:flex-col md:pr-0"
    >
      {GROUPS.map((group, index) => (
        <SettingsNavGroup
          key={group}
          title={group}
          first={index === 0}
          items={SECTIONS.filter((item) => item.group === group && (item.shown?.(data) ?? true))}
          active={active}
          data={data}
        />
      ))}
    </nav>
  );
}

function SettingsNavGroup({
  title,
  first,
  items,
  active,
  data,
}: {
  title: string;
  first: boolean;
  items: SectionDef[];
  active: SettingsSection | undefined;
  data: WorkspaceData;
}) {
  const { Link } = useNavigation();
  const transition = useMotionTransition(spring.morph);
  return (
    <>
      <span
        className={cn(
          "text-muted-foreground hidden px-3 pb-1.5 text-xs font-medium md:block",
          first ? "pt-2" : "pt-5",
        )}
      >
        {title}
      </span>
      {items.map((item) => {
        const isActive = item.id === active;
        const Icon = item.icon;
        return (
          <Link
            key={item.id}
            href={routes.settings(item.id)}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "relative flex h-8 shrink-0 items-center gap-2.5 rounded-sm px-3 text-sm transition-colors duration-(--duration-instant)",
              isActive
                ? "text-link font-medium"
                : "text-text-secondary hover:bg-accent hover:text-foreground",
            )}
          >
            {isActive && (
              <motion.span
                layoutId="settings-nav-active"
                transition={transition}
                aria-hidden
                className="bg-selected absolute inset-0 rounded-sm"
              />
            )}
            <Icon className="relative size-4" aria-hidden />
            <span className="relative">{labelOf(item, data)}</span>
          </Link>
        );
      })}
    </>
  );
}
