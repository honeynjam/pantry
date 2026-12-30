"use client";

import { AvatarStack } from "@pantry/ui/components/avatar-stack";
import { IssueKey } from "@pantry/ui/components/issue-key";
import {
  segmentedCurrent,
  segmentedFrame,
  segmentedItem,
} from "@pantry/ui/components/segmented-control";
import { cn } from "@pantry/ui/lib/utils";
import { InboxIcon, KanbanIcon, ListIcon, SettingsIcon } from "lucide-react";
import type { ComponentType } from "react";
import { EmptyState } from "../components/empty-state";
import { SpaceIcon } from "../components/space-icon";
import { routes, useNavigation } from "../navigation";
import { PageTitle } from "../shell/app-shell";
import { useDocumentTitle } from "../lib/document-title";
import { people, personOf } from "../lib/people";
import type { ScreenProps } from "./screen";

/** The three screens of a space. They share a header, which stays put when switching between them. */
type SpaceScreen = "list" | "board" | "space-settings";

const VIEWS: {
  id: SpaceScreen;
  label: string;
  href: (key: string) => string;
  icon: ComponentType<{ "aria-hidden"?: boolean }>;
}[] = [
  { id: "list", label: "List", href: routes.space, icon: ListIcon },
  { id: "board", label: "Board", href: routes.board, icon: KanbanIcon },
  { id: "space-settings", label: "Settings", href: routes.spaceSettings, icon: SettingsIcon },
];

const TAB_SUFFIX: Record<SpaceScreen, string> = {
  list: "",
  board: " board",
  "space-settings": " settings",
};

/** Header for space pages: avatar, name and key. */
export function SpaceTitle({ data, at: { screen, spaceKey } }: ScreenProps<SpaceScreen>) {
  const space = data.spaces.find((row) => row.key === spaceKey);
  useDocumentTitle((space?.name ?? spaceKey) + TAB_SUFFIX[screen]);
  return (
    <>
      <PageTitle icon={<SpaceIcon space={space ?? { key: spaceKey }} size="sm" />}>
        {space?.name ?? spaceKey}
      </PageTitle>
      <IssueKey value={spaceKey} className="max-sm:hidden" />
    </>
  );
}

/** Right side of the header on space pages: who's here, and the List / Board / Settings switch. */
export function SpaceActions({ data, at: { screen, spaceKey } }: ScreenProps<SpaceScreen>) {
  const { Link, search } = useNavigation();
  if (!data.spaces.some((row) => row.key === spaceKey)) return null;
  // List and board share the filters, so switching keeps them.
  const carry = (id: SpaceScreen) => (id === "space-settings" ? "" : search);
  return (
    <>
      <AvatarStack people={people(data.members).map(personOf)} max={4} className="max-md:hidden" />
      <nav aria-label="Space views" className={segmentedFrame}>
        {VIEWS.map(({ id, label, href, icon: Icon }) => (
          <Link
            key={id}
            href={href(spaceKey) + carry(id)}
            aria-current={id === screen ? "page" : undefined}
            aria-label={label}
            title={label}
            className={cn(segmentedItem, segmentedCurrent)}
          >
            <Icon aria-hidden />
            <span className="max-sm:hidden">{label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}

export function SpaceNotFound({ spaceKey }: { spaceKey: string }) {
  return (
    <EmptyState
      icon={<InboxIcon />}
      title={`There's no space with the key ${spaceKey}`}
      description="It may have been archived. Pick a space from the sidebar."
    />
  );
}
