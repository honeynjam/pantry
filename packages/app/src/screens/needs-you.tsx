"use client";

import { api } from "@pantry/backend/api";
import type { Doc } from "@pantry/backend/dataModel";
import { PersonAvatar } from "@pantry/ui/components/avatar-stack";
import { Button } from "@pantry/ui/components/button";
import { IssueKey } from "@pantry/ui/components/issue-key";
import { PantryAvatar } from "@pantry/ui/components/pantry-avatar";
import { useMutation } from "convex/react";
import { memo, type ReactNode } from "react";
import { toast } from "sonner";
import { DecisionCard } from "../chefs/decision-card";
import { RunActions, RunLinks } from "../chefs/issue-status";
import { useNeedsYou } from "../chefs/needs-you";
import { ReviewActions } from "../chefs/review-actions";
import { useNow } from "../chefs/use-now";
import { useAwaitMarkdownEditor } from "../components/markdown-editor";
import { SpaceIcon } from "../components/space-icon";
import { useIssueActions } from "../issues/actions";
import { EditControls, Editing } from "../issues/editing";
import { useLookups, type Lookups } from "../issues/lookups";
import { StatusPicker } from "../issues/pickers";
import { fullDate, timeAgo } from "../lib/format";
import { personOf, usesChefs } from "../lib/people";
import { routes, useNavigation } from "../navigation";
import { PageTitle, type WorkspaceData } from "../shell/app-shell";
import { describeError } from "./form-error";
import { useDocumentTitle } from "../lib/document-title";
import type { Screen } from "./screen";

/** "Needs you": everything waiting on me across spaces, oldest first, each with what I can do about it. */
export const screen: Screen<"needs-you"> = {
  Title: function NeedsYouTitle() {
    useDocumentTitle("Needs you");
    return <PageTitle>Needs you</PageTitle>;
  },
  Body: NeedsYou,
};

type Items = NonNullable<ReturnType<typeof useNeedsYou>>;

/** The page without its shell. */
export function NeedsYou({ data }: { data: WorkspaceData }) {
  const items = useNeedsYou();
  const lookups = useLookups(data);
  const chefs = usesChefs(data);
  // The questions are markdown. From the last visit they're here before the editor is.
  const awaitsEditor = useAwaitMarkdownEditor();
  if (items === undefined || (items.decisions.length > 0 && awaitsEditor)) return null;
  if (items.count === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <PantryAvatar
          seed="needs-you"
          shape="jam"
          color="red"
          expression="happy"
          hat={chefs}
          className="mb-4 size-14"
        />
        <p className="text-foreground text-lg font-medium text-balance">Nothing needs you</p>
        <p className="text-text-secondary mt-1 max-w-sm text-sm text-pretty">
          {chefs
            ? "Questions for you, issues waiting for your review and chefs that are stuck show up here, from every space."
            : "Questions for you and issues waiting for your review show up here, from every space."}
        </p>
      </div>
    );
  }
  return (
    <Editing allowed={items.live}>
      <div className="px-page mx-auto flex w-full max-w-216 flex-col gap-10 pt-4 pb-16">
        {items.decisions.length > 0 && (
          <Section title="Questions" count={items.decisions.length}>
            <ul className="flex flex-col gap-3">
              {items.decisions.map((decision) => (
                <li key={decision._id}>
                  <DecisionCard
                    decision={decision}
                    members={lookups.data.members}
                    me={lookups.data.me}
                  >
                    <IssueLine issue={decision.issue} data={data} />
                  </DecisionCard>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {items.stuck.length + items.stopped.length > 0 && (
          <Section title="Stuck" count={items.stuck.length + items.stopped.length}>
            <Rows>
              {items.stopped.map((chef) => (
                <StoppedRow key={chef.chefId} stopped={chef} lookups={lookups} />
              ))}
              {items.stuck.map((run) => (
                <StuckRow key={run._id} run={run} data={data} lookups={lookups} />
              ))}
            </Rows>
          </Section>
        )}
        {items.reviews.length > 0 && (
          <Section title="To review" count={items.reviews.length}>
            <Rows>
              {items.reviews.map((item) => (
                <ReviewRow key={item.issue._id} item={item} data={data} lookups={lookups} />
              ))}
            </Rows>
          </Section>
        )}
      </div>
    </Editing>
  );
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-2.5">
      <h2 className="text-foreground flex items-baseline gap-2 text-lg">
        {title}
        <span className="text-muted-foreground tabular text-sm font-normal">{count}</span>
      </h2>
      {children}
    </section>
  );
}

const Rows = ({ children }: { children: ReactNode }) => (
  <ul className="divide-border-subtle border-border bg-surface flex flex-col divide-y rounded-lg border">
    {children}
  </ul>
);

type InboxIssue = Items["reviews"][number]["issue"];

/** Space, key and title, linking to the issue. */
function IssueLine({ issue, data }: { issue: InboxIssue; data: WorkspaceData }) {
  const { Link } = useNavigation();
  const space = data.spaces.find((row) => row._id === issue.spaceId);
  return (
    <Link
      href={routes.issue(issue.key)}
      className="group flex w-fit max-w-full min-w-0 items-center gap-2 rounded-xs text-sm"
    >
      {space && <SpaceIcon space={space} size="xs" />}
      <IssueKey value={issue.key} className="shrink-0" />
      <span className="text-foreground truncate font-medium underline-offset-4 group-hover:underline">
        {issue.title}
      </span>
    </Link>
  );
}

function Ago({ at, now }: { at: number; now: number }) {
  return (
    <time dateTime={new Date(at).toISOString()} title={fullDate(at)}>
      {timeAgo(at, now)}
    </time>
  );
}

/** The first lines of a handover or review: enough to decide whether to open it. */
const plain = (markdown: string) =>
  markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#*_`>]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

const ReviewRow = memo(function ReviewRow({
  item,
  data,
  lookups,
}: {
  item: Items["reviews"][number];
  data: WorkspaceData;
  lookups: Lookups;
}) {
  const { issue } = item;
  const actions = useIssueActions();
  const now = useNow();
  const assignee = lookups.member(issue.assigneeId);
  const reviewer = issue.review ? lookups.member(issue.review.byId) : undefined;
  const text = item.notes ?? item.summary;
  const worker = lookups.member(item.workerId ?? undefined);
  const says =
    issue.review?.state === "accepted"
      ? `Approved by ${reviewer?.displayName ?? "someone"}, not finished yet`
      : issue.review?.state === "changes" && reviewer
        ? `${reviewer.displayName} still wants changes after ${issue.review.round} rounds`
        : reviewer
          ? `${reviewer.displayName} approved it`
          : worker || (assignee && assignee._id !== lookups.data.me._id)
            ? `${(worker ?? assignee)!.displayName} is done with it`
            : "In review";
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3">
      <PersonAvatar
        person={personOf(reviewer ?? worker ?? assignee ?? lookups.data.me)}
        mood={issue.review?.state === "changes" ? "stuck" : "done"}
        size="lg"
        className="mt-0.5"
      />
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
        <IssueLine issue={issue} data={data} />
        <span className="text-muted-foreground flex flex-wrap items-center gap-x-3 text-xs">
          <span>{says}</span>
          <Ago at={issue.updatedAt} now={now} />
          <RunLinks run={item} />
        </span>
        {text && (
          <p className="text-text-secondary line-clamp-2 text-sm text-pretty">{plain(text)}</p>
        )}
      </div>
      <div className="flex items-center gap-1.5 max-sm:pl-11">
        <EditControls>
          <StatusPicker
            statuses={data.statuses}
            value={issue.statusId}
            onChange={(statusId) => void actions.move(issue._id, statusId)}
          />
          <ReviewActions
            issue={issue}
            chefName={assignee?.chef ? assignee.displayName : undefined}
            chefMerges={item.chefMerges}
          />
        </EditControls>
      </div>
    </li>
  );
});

function StuckRow({
  run,
  data,
  lookups,
}: {
  run: Items["stuck"][number];
  data: WorkspaceData;
  lookups: Lookups;
}) {
  const now = useNow();
  const chef: Doc<"members"> | undefined = lookups.member(run.chefId);
  const name = chef?.displayName ?? "A chef";
  const gaveBack = run.state === "givenBack";
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3">
      <PersonAvatar person={personOf(chef)} mood="stuck" size="lg" className="mt-0.5" />
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
        <IssueLine issue={run.issue} data={data} />
        <span className="text-muted-foreground flex flex-wrap items-center gap-x-3 text-xs">
          <span>{gaveBack ? `${name} gave it back` : `${name} went quiet`}</span>
          <Ago at={run.updatedAt} now={now} />
        </span>
        <p className="text-text-secondary text-sm text-pretty">
          {run.reason ??
            `Check that ${name}'s agent is still running. You can take the issue over, or let chefs try again.`}
        </p>
      </div>
      <div className="max-sm:pl-11">
        <EditControls>
          <RunActions issueId={run.issue._id} stuck />
        </EditControls>
      </div>
    </li>
  );
}

/** A chef that has stopped, or whose agent can't do anything: its work waits until somebody has a look. */
function StoppedRow({ stopped, lookups }: { stopped: Items["stopped"][number]; lookups: Lookups }) {
  const { Link } = useNavigation();
  const update = useMutation(api.chefs.update);
  const now = useNow();
  const failing = stopped.health === "failing";
  const chef = lookups.member(stopped.chefId);
  const name = chef?.displayName ?? "A chef";
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3">
      <PersonAvatar person={personOf(chef)} mood="stuck" size="lg" className="mt-0.5" />
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
        <span className="text-foreground text-sm font-medium">
          {failing ? `${name} can't work` : `${name} has stopped`}
        </span>
        <span className="text-muted-foreground text-xs">
          {failing ? "Trying since " : "Last seen "}
          <Ago at={(failing ? stopped.failingSince : stopped.seenAt)!} now={now} />
        </span>
        <p className="text-text-secondary text-sm text-pretty">
          {failing
            ? "Its agent starts but doesn't check in. Its terminal says why: often it's signed out or out of quota."
            : "It only runs while its terminal or scheduler does. Start it again, or pause it if you don't need it now."}
        </p>
      </div>
      <div className="flex items-center gap-1.5 max-sm:pl-11">
        <EditControls>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              try {
                await update({ chefId: stopped.chefId, paused: true });
              } catch (err) {
                toast.error(describeError(err, "Couldn't pause it."));
              }
            }}
          >
            Pause
          </Button>
        </EditControls>
        <Button
          size="sm"
          variant="secondary"
          nativeButton={false}
          render={<Link href={routes.chef(stopped.chefId)} />}
        >
          {failing ? `Open ${name}` : "Start it again"}
        </Button>
      </div>
    </li>
  );
}
