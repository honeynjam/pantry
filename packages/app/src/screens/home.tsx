"use client";

import { api } from "@pantry/backend/api";
import type { Doc } from "@pantry/backend/dataModel";
import { AvatarStack } from "@pantry/ui/components/avatar-stack";
import { Button } from "@pantry/ui/components/button";
import { StatusGlyph } from "@pantry/ui/components/status-glyph";
import { cn } from "@pantry/ui/lib/utils";
import { useQuery } from "convex/react";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { SpaceAvatar } from "../components/space-avatar";
import { EntryGate } from "../entry";
import { statusColor, type ListIssue } from "../issues/lookups";
import { byUrgency } from "../issues/urgency";
import { addDays, formatDay, today } from "../lib/format";
import { useStable } from "../lib/stable";
import { groupSpaces, KIND_LABEL, modeOf } from "../lib/vocabulary";
import { routes, useNavigation } from "../navigation";
import { useAppCommands } from "../shell/app-commands";
import { AppShell, type WorkspaceData } from "../shell/app-shell";
import { NotMemberScreen } from "./not-member";

/** How many of my issues Home lists before "All my issues". */
const SHOWN = 8;

/** Home: what's on my plate across the workspace, and the way into each space. */
export function HomePage() {
  return (
    <EntryGate allow={["ready", "not-member"]}>
      {(state) =>
        state.kind === "not-member" ? (
          <NotMemberScreen />
        ) : (
          <AppShell title={() => null}>{(data) => <WorkspaceHome data={data} />}</AppShell>
        )
      }
    </EntryGate>
  );
}

function WorkspaceHome({ data }: { data: WorkspaceData }) {
  const mine = useStable(useQuery(api.issues.listMine));
  const { Link } = useNavigation();
  const commands = useAppCommands();
  const sorted = useMemo(
    () => (mine === undefined ? undefined : [...mine].sort(byUrgency(data.statuses))),
    [mine, data.statuses],
  );
  const groups = groupSpaces(modeOf(data.workspace), data.spaces);

  return (
    <div className="px-page mx-auto flex w-full max-w-216 flex-col gap-10 pt-6 pb-16 md:pt-10">
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-foreground truncate text-2xl">{data.workspace.name}</h1>
            <p className="text-text-secondary mt-0.5 text-sm text-pretty">
              Your open issues and the {spaceNoun(groups)} they belong to.
            </p>
          </div>
          {data.members.length > 1 && (
            <Link
              href={routes.settings("members")}
              className="rounded-full max-sm:hidden"
              aria-label={`${data.members.length} members`}
            >
              <AvatarStack
                people={data.members.map((member) => ({
                  id: member._id,
                  name: member.displayName,
                  avatarUrl: member.avatarUrl,
                }))}
                max={4}
              />
            </Link>
          )}
        </div>
        <Overview issues={sorted} statuses={data.statuses} />
      </div>

      <section aria-labelledby="home-mine" className="flex flex-col gap-2">
        <div className="flex min-h-9 items-center gap-3">
          <h2 id="home-mine" className="text-foreground text-lg">
            Assigned to you
          </h2>
          {sorted !== undefined && sorted.length > 0 && (
            <Button
              variant="ghost"
              className="-mr-2 ml-auto"
              nativeButton={false}
              render={<Link href={routes.myIssues} />}
            >
              {sorted.length > SHOWN ? `All ${sorted.length} issues` : "My issues"}
              <ChevronRightIcon />
            </Button>
          )}
        </div>
        {sorted === undefined ? (
          <div className="h-44" aria-busy="true" />
        ) : sorted.length === 0 ? (
          <div className="flex flex-col items-start gap-3 pb-2">
            <p className="text-text-secondary text-sm">
              Nothing is assigned to you right now. Issues you take or are given show up here.
            </p>
            {data.spaces.length > 0 && (
              <Button
                variant="secondary"
                onClick={() => commands.newIssue({ assigneeId: data.me._id })}
              >
                <PlusIcon />
                New issue
              </Button>
            )}
          </div>
        ) : (
          <ul className="-mx-3 flex flex-col">
            {sorted.slice(0, SHOWN).map((issue) => (
              <HomeIssue key={issue._id} issue={issue} data={data} />
            ))}
          </ul>
        )}
      </section>

      {groups.map((group) => (
        <section
          key={group.kind}
          aria-labelledby={`home-${group.kind}`}
          className="flex flex-col gap-2"
        >
          <div className="flex min-h-9 items-center gap-3">
            <h2 id={`home-${group.kind}`} className="text-foreground text-lg">
              {group.heading}
            </h2>
            <Button
              variant="ghost"
              className="-mr-2 ml-auto"
              onClick={() => commands.newSpace(group.kind)}
            >
              <PlusIcon />
              New {KIND_LABEL[group.kind].one.toLowerCase()}
            </Button>
          </div>
          {group.spaces.length === 0 ? (
            <p className="text-text-secondary text-sm">
              No {group.heading.toLowerCase()} yet. Issues live in one, so add the first to get
              going.
            </p>
          ) : (
            <ul className="-mx-3 flex flex-col">
              {group.spaces.map((space) => {
                const projects = data.projects.filter((project) => project.spaceId === space._id);
                return (
                  <li key={space._id}>
                    <HomeRow href={routes.space(space.key)}>
                      <SpaceAvatar space={space} size="sm" />
                      <span className="text-foreground min-w-0 flex-1 truncate">{space.name}</span>
                      {projects.length > 0 && (
                        <span className="text-muted-foreground tabular text-sm max-sm:hidden">
                          {projects.length} {projects.length === 1 ? "project" : "projects"}
                        </span>
                      )}
                      <span className="text-muted-foreground tabular w-12 text-right text-sm">
                        {space.key}
                      </span>
                    </HomeRow>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

const spaceNoun = (groups: { heading: string }[]) =>
  groups.map((group) => group.heading.toLowerCase()).join(" and ");

function HomeRow({ href, children }: { href: string; children: ReactNode }) {
  const { Link } = useNavigation();
  return (
    <Link
      href={href}
      className="hover:bg-accent flex h-11 items-center gap-3 rounded-[12px] px-3 text-sm transition-colors duration-(--duration-instant)"
    >
      {children}
    </Link>
  );
}

function HomeIssue({ issue, data }: { issue: ListIssue; data: WorkspaceData }) {
  const status = data.statuses.find((row) => row._id === issue.statusId);
  const space = data.spaces.find((row) => row._id === issue.spaceId);
  const overdue = issue.dueDate !== undefined && issue.dueDate < today();
  return (
    <li>
      <HomeRow href={routes.issue(issue.key)}>
        {status && (
          <StatusGlyph
            category={status.category}
            color={statusColor(status)}
            title={status.name}
            className="shrink-0"
          />
        )}
        <span className="text-foreground min-w-0 flex-1 truncate">{issue.title}</span>
        {issue.dueDate && (
          <span
            className={cn(
              "tabular shrink-0 text-sm",
              overdue ? "text-destructive" : "text-muted-foreground",
            )}
          >
            {overdue && <span className="sr-only">Overdue: </span>}
            {formatDay(issue.dueDate)}
          </span>
        )}
        <span className="text-muted-foreground tabular w-16 shrink-0 text-right text-sm max-sm:hidden">
          {issue.key}
        </span>
        {space && <SpaceAvatar space={space} size="sm" />}
      </HomeRow>
    </li>
  );
}

/** Three figures about my open issues: how many and how far along, due within a week, overdue. */
function Overview({
  issues,
  statuses,
}: {
  issues: ListIssue[] | undefined;
  statuses: Doc<"statuses">[];
}) {
  const now = today();
  const week = addDays(7);
  const overdue = issues?.filter((issue) => issue.dueDate && issue.dueDate < now).length;
  const dueSoon = issues?.filter(
    (issue) => issue.dueDate && issue.dueDate >= now && issue.dueDate <= week,
  ).length;
  const parts = statuses
    .map((status) => ({
      status,
      count: issues?.filter((issue) => issue.statusId === status._id).length ?? 0,
    }))
    .filter((part) => part.count > 0);
  const summary = parts.map((part) => `${part.count} ${part.status.name}`).join(", ");
  return (
    <dl className="bg-surface-muted grid grid-cols-2 gap-y-5 rounded-[24px] px-6 py-5 sm:grid-cols-[2fr_1fr_1fr]">
      <Figure label="Open" value={issues?.length} className="max-sm:col-span-2">
        {parts.length > 0 && (
          <span
            role="img"
            aria-label={summary}
            title={summary}
            className="flex h-1.5 w-full max-w-44 gap-0.5 overflow-hidden rounded-full"
          >
            {parts.map((part) => (
              <span
                key={part.status._id}
                className="h-full min-w-1.5 rounded-[2px]"
                style={{ flexGrow: part.count, background: statusColor(part.status) }}
              />
            ))}
          </span>
        )}
      </Figure>
      <Figure
        label="Due in 7 days"
        value={dueSoon}
        className="sm:border-border-strong sm:border-l sm:pl-6"
      />
      <Figure
        label="Overdue"
        value={overdue}
        alert={(overdue ?? 0) > 0}
        className="sm:border-border-strong sm:border-l sm:pl-6"
      />
    </dl>
  );
}

function Figure({
  label,
  value,
  alert = false,
  className,
  children,
}: {
  label: string;
  value: number | undefined;
  alert?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-text-secondary text-sm">{label}</dt>
      <dd
        className={cn(
          "tabular mt-0.5 flex h-7 items-center gap-4 text-xl",
          alert ? "text-destructive" : "text-foreground",
        )}
      >
        {/* Holds its place while the numbers load. */}
        {value ?? " "}
        {children}
      </dd>
    </div>
  );
}
