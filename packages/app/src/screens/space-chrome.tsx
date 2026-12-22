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
import { SpaceAvatar } from "../components/space-avatar";
import { routes, useNavigation } from "../navigation";
import { PageTitle, type WorkspaceData } from "../shell/app-shell";

export type SpaceView = "list" | "board" | "settings";

const VIEWS: {
  id: SpaceView;
  label: string;
  href: (key: string) => string;
  icon: ComponentType<{ "aria-hidden"?: boolean }>;
}[] = [
  { id: "list", label: "List", href: routes.space, icon: ListIcon },
  { id: "board", label: "Board", href: routes.board, icon: KanbanIcon },
  { id: "settings", label: "Settings", href: routes.spaceSettings, icon: SettingsIcon },
];

/** Header for space pages: avatar, name and key. */
export function SpaceTitle({ data, spaceKey }: { data: WorkspaceData; spaceKey: string }) {
  const space = data.spaces.find((row) => row.key === spaceKey);
  return (
    <>
      <PageTitle icon={<SpaceAvatar space={space ?? { key: spaceKey }} size="sm" />}>
        {space?.name ?? spaceKey}
      </PageTitle>
      <IssueKey value={spaceKey} className="max-sm:hidden" />
    </>
  );
}

/** Right side of the header on space pages: who's here, and the List / Board / Settings switch. */
export function SpaceActions({
  data,
  spaceKey,
  view,
}: {
  data: WorkspaceData;
  spaceKey: string;
  view: SpaceView;
}) {
  const { Link, search } = useNavigation();
  if (!data.spaces.some((row) => row.key === spaceKey)) return null;
  // List and board share the filters, so switching keeps them.
  const carry = (id: SpaceView) => (id === "settings" ? "" : search);
  return (
    <>
      <AvatarStack
        people={data.members.map((member) => ({
          id: member._id,
          name: member.displayName,
          avatarUrl: member.avatarUrl,
        }))}
        max={4}
        className="max-md:hidden"
      />
      <nav aria-label="Space views" className={segmentedFrame}>
        {VIEWS.map(({ id, label, href, icon: Icon }) => (
          <Link
            key={id}
            href={href(spaceKey) + carry(id)}
            aria-current={id === view ? "page" : undefined}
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
