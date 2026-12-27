"use client";

import { api } from "@pantry/backend/api";
import type { Doc } from "@pantry/backend/dataModel";
import { PersonAvatar } from "@pantry/ui/components/avatar-stack";
import { Button } from "@pantry/ui/components/button";
import { IssueKey } from "@pantry/ui/components/issue-key";
import { PantryAvatar } from "@pantry/ui/components/pantry-avatar";
import { useMutation } from "convex/react";
import { ExternalLinkIcon } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { DecisionCard } from "../chefs/decision-card";
import { useNeedsYou } from "../chefs/needs-you";
import { ReviewActions } from "../chefs/review-actions";
import { useNow } from "../chefs/use-now";
import { SpaceIcon } from "../components/space-icon";
import { EntryGate } from "../entry";
import { useIssueActions } from "../issues/actions";
import { useLookups, type Lookups } from "../issues/lookups";
import { StatusPicker } from "../issues/pickers";
import { fullDate, timeAgo } from "../lib/format";
import { personOf, usesChefs } from "../lib/people";
import { routes, useNavigation } from "../navigation";
import { AppShell, PageTitle, type WorkspaceData } from "../shell/app-shell";
import { describeError } from "./form-error";
import { NotMemberScreen } from "./not-member";

/** "Needs you": everything waiting on me across spaces, oldest first, each with what I can do about it. */
export function NeedsYouPage() {
  return (
    <EntryGate allow={["ready", "not-member"]}>
      {(state) =>
        state.kind === "not-member" ? (
          <NotMemberScreen />
        ) : (
          <AppShell title={() => <PageTitle>Needs you</PageTitle>}>
            {(data) => <NeedsYou data={data} />}
          </AppShell>
        )
      }
    </EntryGate>
  );
}

type Items = NonNullable<ReturnType<typeof useNeedsYou>>;

function NeedsYou({ data }: { data: WorkspaceData }) {
  const items = useNeedsYou();
  const lookups = useLookups(data);
  const chefs = usesChefs(data);
  if (items === undefined) return null;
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
      {items.stuck.length > 0 && (
        <Section title="Stuck" count={items.stuck.length}>
          <Rows>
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

function ReviewRow({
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
  const says = !reviewer
    ? assignee
      ? `${assignee.displayName} is done with it`
      : "In review"
    : issue.review?.state === "changes"
      ? `${reviewer.displayName} still wants changes after ${issue.review.round} rounds`
      : `${reviewer.displayName} approved it`;
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3">
      <PersonAvatar
        person={personOf(reviewer ?? assignee ?? lookups.data.me)}
        mood={issue.review?.state === "changes" ? "stuck" : "done"}
        size="lg"
        className="mt-0.5"
      />
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
        <IssueLine issue={issue} data={data} />
        <span className="text-muted-foreground flex flex-wrap items-center gap-x-3 text-xs">
          <span>{says}</span>
          <Ago at={issue.updatedAt} now={now} />
          {item.previewUrl && (
            <a
              href={item.previewUrl}
              target="_blank"
              rel="noreferrer"
              className="text-link flex items-center gap-1 hover:underline"
            >
              Preview
              <ExternalLinkIcon className="size-3" aria-hidden />
            </a>
          )}
        </span>
        {text && (
          <p className="text-text-secondary line-clamp-2 text-sm text-pretty">{plain(text)}</p>
        )}
      </div>
      <div className="flex items-center gap-1.5 max-sm:pl-11">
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
      </div>
    </li>
  );
}

function StuckRow({
  run,
  data,
  lookups,
}: {
  run: Items["stuck"][number];
  data: WorkspaceData;
  lookups: Lookups;
}) {
  const letChefsRetry = useMutation(api.inbox.letChefsRetry);
  const takeFromChef = useMutation(api.inbox.takeFromChef);
  const now = useNow();
  const chef: Doc<"members"> | undefined = lookups.member(run.chefId);
  const name = chef?.displayName ?? "A chef";
  const act = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (err) {
      toast.error(describeError(err, "Couldn't do that."));
    }
  };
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
            `Check that ${name}'s agent is still running, or take the issue back so another chef can have it.`}
        </p>
      </div>
      <Button
        size="sm"
        variant="secondary"
        className="max-sm:ml-11"
        onClick={() =>
          void act(() =>
            gaveBack
              ? letChefsRetry({ issueId: run.issue._id })
              : takeFromChef({ issueId: run.issue._id }),
          )
        }
      >
        {gaveBack ? "Let chefs try again" : "Take it back"}
      </Button>
    </li>
  );
}
