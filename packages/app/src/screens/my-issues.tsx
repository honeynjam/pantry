"use client";

import { api } from "@pantry/backend/api";
import { useQuery } from "convex/react";
import { CircleUserRoundIcon } from "lucide-react";
import { useMemo } from "react";
import { EmptyState } from "../components/empty-state";
import { EntryGate } from "../entry";
import { FilterBar, TitleFilter, useIssueFilters } from "../issues/filter-bar";
import { applyFilters, EMPTY_FILTERS, hasFilters } from "../issues/filters";
import { useLookups } from "../issues/lookups";
import { useStable } from "../lib/stable";
import type { NewIssueDefaults } from "../issues/new-issue-dialog";
import { useAppCommands } from "../shell/app-commands";
import { AppShell, PageTitle, type WorkspaceData } from "../shell/app-shell";
import { NotMemberScreen } from "./not-member";
import { IssueList, IssueToolbar, issueCount, NoMatches } from "./space";

/** My issues (spec §4): open issues assigned to me (Todo, In Progress, In Review) across projects. */
export function MyIssuesPage() {
  return (
    <EntryGate allow={["ready", "not-member"]}>
      {(state) =>
        state.kind === "not-member" ? (
          <NotMemberScreen />
        ) : (
          <AppShell title={() => <PageTitle>My issues</PageTitle>}>
            {(data) => <MyIssues data={data} />}
          </AppShell>
        )
      }
    </EntryGate>
  );
}

function MyIssues({ data }: { data: WorkspaceData }) {
  const issues = useStable(useQuery(api.issues.listMine));
  const lookups = useLookups(data);
  const commands = useAppCommands();
  const { filters, setFilters, setTitle } = useIssueFilters();
  const visible = useMemo(
    () =>
      issues === undefined
        ? undefined
        : applyFilters(issues, filters, {
            me: data.me._id,
            statuses: data.statuses,
            labels: data.labels,
          }),
    [issues, filters, data.me._id, data.statuses, data.labels],
  );
  // New issues from here are mine, in the project I was last in.
  const newIssue = (defaults: NewIssueDefaults = {}) =>
    commands.newIssue({ ...defaults, assigneeId: data.me._id });

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <IssueToolbar
        count={issueCount(issues, visible)}
        search={<TitleFilter value={filters.q} onChange={setTitle} />}
      >
        <FilterBar
          filters={filters}
          setFilters={setFilters}
          lookups={lookups}
          facets={["status", "label", "priority"]}
        />
      </IssueToolbar>
      {issues === undefined || visible === undefined ? null : issues.length === 0 ? (
        <EmptyState
          icon={<CircleUserRoundIcon />}
          title="Nothing assigned to you"
          description="Open issues assigned to you show up here, across projects. Press I on an issue to take it."
        />
      ) : visible.length === 0 && hasFilters(filters) ? (
        <NoMatches onClear={() => setFilters(EMPTY_FILTERS)} />
      ) : (
        <IssueList issues={visible} lookups={lookups} newIssue={newIssue} order="updated" />
      )}
    </div>
  );
}
