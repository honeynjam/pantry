"use client";

import { api } from "@pantry/backend/api";
import type { Doc, Id } from "@pantry/backend/dataModel";
import {
  chefHealth,
  isStaleRun,
  needsPersonReview,
  readyToMerge,
  reviewRoundsOf,
  type MergeRule,
} from "@pantry/backend/rules";
import { PersonAvatar } from "@pantry/ui/components/avatar-stack";
import { Button } from "@pantry/ui/components/button";
import type { ChefMood } from "@pantry/ui/lib/pantry-avatars";
import { focusRing } from "@pantry/ui/lib/styles";
import { cn } from "@pantry/ui/lib/utils";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ExternalLinkIcon, GitBranchIcon } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import type { IssueActions } from "../issues/actions";
import { EditControls } from "../issues/editing";
import type { Lookups } from "../issues/lookups";
import { timeAgo } from "../lib/format";
import { personOf } from "../lib/people";
import { routes, useNavigation } from "../navigation";
import { describeError } from "../screens/form-error";
import { DecisionCard } from "./decision-card";
import { ReviewActions } from "./review-actions";
import { looksAgain } from "./status";
import { useNow } from "./use-now";

type IssueData = NonNullable<FunctionReturnType<typeof api.issues.get>>;

/** A quiet strip: whose move it is, and what you can do about it. */
function Strip({
  member,
  mood,
  title,
  detail,
  children,
}: {
  member: Doc<"members"> | undefined;
  mood?: ChefMood;
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="border-border bg-surface flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-4 py-3">
      <PersonAvatar person={personOf(member)} size="lg" mood={mood} />
      <div className="flex min-w-0 flex-1 basis-56 flex-col">
        <span className="text-foreground text-sm">{title}</span>
        {detail && (
          <span className="text-text-secondary flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-pretty">
            {detail}
          </span>
        )}
      </div>
      <EditControls>{children}</EditControls>
    </div>
  );
}

/** The branch to look at or merge. Clicking copies it: the next step is in a terminal or on GitHub. */
function Branch({ name }: { name: string }) {
  return (
    <button
      type="button"
      title="Copy the branch name"
      onClick={async () => {
        await navigator.clipboard.writeText(name);
        toast("Copied the branch name");
      }}
      className={cn(
        "hover:text-foreground flex min-w-0 items-center gap-1 rounded-xs font-mono transition-colors duration-(--duration-instant)",
        focusRing,
      )}
    >
      <GitBranchIcon className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{name}</span>
    </button>
  );
}

/** Branch, preview and other links a chef recorded. */
export function RunLinks({
  run,
}: {
  run: { branch?: string | null; previewUrl?: string | null; links?: Doc<"runs">["links"] };
}) {
  return (
    <>
      {run.branch && <Branch name={run.branch} />}
      {[
        ...(run.previewUrl ? [{ label: "Preview", url: run.previewUrl }] : []),
        ...(run.links ?? []),
      ].map((link) => (
        <a
          key={`${link.label}-${link.url}`}
          href={link.url}
          target="_blank"
          rel="noreferrer"
          className="text-link flex items-center gap-1 hover:underline"
        >
          {link.label}
          <ExternalLinkIcon className="size-3" aria-hidden />
        </a>
      ))}
    </>
  );
}

/**
 * Whose move it is on an issue chefs or decisions touch: open questions, the chef working on it, a
 * given-back run, a review waiting for you, or the chef that takes it next. Renders nothing for every
 * other issue.
 */
export function IssueChefStatus({
  result,
  lookups,
  actions,
}: {
  result: IssueData;
  lookups: Lookups;
  actions: IssueActions;
}) {
  const { issue, space, decisions, runs, hasReviewer, merging, takers } = result;
  const open = decisions.filter((decision) => decision.state === "open");
  const run = issue.run ? runs.find((row) => row._id === issue.run!.id) : undefined;
  const strip = run ? (
    <RunStrip issue={issue} run={run} merging={merging} lookups={lookups} />
  ) : issue.statusCategory === "review" && (issue.review || runs.length > 0) ? (
    reviewStrip({ issue, space, runs, hasReviewer, merging, lookups })
  ) : takers.length > 0 ? (
    <TakersStrip issue={issue} takers={takers} lookups={lookups} actions={actions} />
  ) : null;
  if (open.length === 0 && !strip) return null;
  return (
    <section aria-label="Whose move it is" className="flex flex-col gap-2">
      {open.map((decision) => (
        <DecisionCard
          key={decision._id}
          decision={decision}
          members={lookups.data.members}
          me={lookups.data.me}
        />
      ))}
      {strip}
    </section>
  );
}

/** "Toast", "Toast or Jam", "Toast, Jam or Egg". */
const anyOf = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;

/** Nobody is on it yet: which chef takes it, or what's in the way. So labelling or assigning one gets an answer. */
function TakersStrip({
  issue,
  takers,
  lookups,
  actions,
}: {
  issue: Doc<"issues">;
  takers: IssueData["takers"];
  lookups: Lookups;
  actions: IssueActions;
}) {
  const { Link } = useNavigation();
  const nameOf = (chefId: Id<"members">) => lookups.member(chefId)?.displayName ?? "A chef";
  const now = useNow();
  const here = takers.filter((row) => row.moveTo === undefined);
  const going = here.filter((row) => !row.paused && chefHealth(row.signs, now) === "running");
  if (going.length > 0) {
    // Whichever looks first takes it.
    const waits = going.map((row) => looksAgain(row.signs, now));
    return (
      <Strip
        member={lookups.member(going[0]!.chefId)}
        title={`${anyOf(going.map((row) => nameOf(row.chefId)))} ${issue.statusCategory === "started" ? "carries on with this next" : "takes this next"}`}
        detail={waits.length === 1 && waits[0] ? <span>{waits[0]}</span> : undefined}
      />
    );
  }
  const first = here[0];
  if (first) {
    const name = nameOf(first.chefId);
    return (
      <Strip
        member={lookups.member(first.chefId)}
        title={
          first.paused
            ? `This is for ${name}, but it's paused`
            : `This is for ${name}, but it isn't running`
        }
      >
        <Button
          size="sm"
          variant="secondary"
          nativeButton={false}
          render={<Link href={routes.chef(first.chefId)} />}
        >
          {first.paused ? `Open ${name}` : `Start ${name}`}
        </Button>
      </Strip>
    );
  }
  const other = takers[0]!;
  const status = lookups.data.statuses.find((row) => row._id === other.moveTo);
  if (!status) return null;
  return (
    <Strip
      member={lookups.member(other.chefId)}
      title={`${nameOf(other.chefId)} only takes issues from ${status.name}`}
    >
      <Button
        size="sm"
        variant="secondary"
        onClick={() => void actions.move(issue._id, status._id)}
      >
        Move to {status.name}
      </Button>
    </Strip>
  );
}

/**
 * What a person can do about an issue a chef has or gave back: make it theirs, or put it back in line. In
 * Needs you and on the issue.
 */
export function RunActions({
  issueId,
  stuck,
}: {
  issueId: Id<"issues">;
  /** It gave the issue back or went quiet, so chefs could try again. */
  stuck: boolean;
}) {
  const takeFromChef = useMutation(api.inbox.takeFromChef);
  const letChefsRetry = useMutation(api.inbox.letChefsRetry);
  const act = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (err) {
      toast.error(describeError(err, "Couldn't do that."));
    }
  };
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Button size="sm" variant="ghost" onClick={() => void act(() => takeFromChef({ issueId }))}>
        Take over
      </Button>
      {stuck && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void act(() => letChefsRetry({ issueId }))}
        >
          Let chefs try again
        </Button>
      )}
    </div>
  );
}

function RunStrip({
  issue,
  run,
  merging,
  lookups,
}: {
  issue: Doc<"issues">;
  run: Doc<"runs">;
  merging: MergeRule;
  lookups: Lookups;
}) {
  const now = useNow();
  const chef = lookups.member(run.chefId);
  const name = chef?.displayName ?? "A chef";
  const worker = lookups.member(issue.assigneeId);

  if (run.state === "givenBack") {
    return (
      <Strip
        member={chef}
        mood="stuck"
        title={`${name} gave this back`}
        detail={<span>{run.summary}</span>}
      >
        <RunActions issueId={issue._id} stuck />
      </Strip>
    );
  }
  const quiet = isStaleRun(run, now);
  const doing =
    run.kind === "review" ? "reviewing this" : run.merging ? "merging this" : "working on this";
  return (
    <Strip
      member={chef}
      mood={quiet ? "stuck" : run.state === "waiting" ? "asking" : "working"}
      title={
        run.state === "waiting"
          ? `${name} is waiting for your answer`
          : run.state === "answered"
            ? `${name} has your answer and carries on in a moment`
            : quiet
              ? `${name} has gone quiet`
              : `${name} is ${doing}`
      }
      detail={
        <>
          <span>Checked in {timeAgo(run.updatedAt, now)}</span>
          {run.note && <span>{run.note}</span>}
          <RunLinks run={run} />
        </>
      }
    >
      {run.kind === "review" ? (
        // Nobody has to wait for a reviewer: a person's word ends the review.
        <ReviewActions
          issue={issue}
          chefName={worker?.chef ? worker.displayName : undefined}
          chefMerges={merging !== "person"}
        />
      ) : (
        <RunActions issueId={issue._id} stuck={quiet} />
      )}
    </Strip>
  );
}

/** Returns the strip as an element, or null when it isn't a person's or a reviewer's move. */
function reviewStrip({
  issue,
  space,
  runs,
  hasReviewer,
  merging,
  lookups,
}: {
  issue: Doc<"issues">;
  space: Doc<"spaces"> | null;
  runs: Doc<"runs">[];
  hasReviewer: boolean;
  merging: MergeRule;
  lookups: Lookups;
}) {
  if (!space) return null;
  const finished = runs.filter((row) => row.state === "finished");
  const work = finished.filter((row) => row.kind === "work").at(-1);
  const worker = lookups.member(work?.chefId);
  const links = work ? <RunLinks run={work} /> : null;
  const by = lookups.member(issue.review?.byId);
  const byName = by?.displayName ?? "Someone";

  if (readyToMerge(issue, merging)) {
    const merger = lookups.member(issue.assigneeId)?.displayName ?? "Its chef";
    return (
      <Strip
        member={by}
        mood="done"
        title={`${byName} approved this`}
        detail={
          <>
            <span>{merger} merges it the next time it wakes.</span>
            {links}
          </>
        }
      >
        <ReviewActions issue={issue} chefName={merger} approved />
      </Strip>
    );
  }
  const chefName =
    issue.assigneeId === work?.chefId ? lookups.member(work?.chefId)?.displayName : undefined;
  const reviewActions = (
    <ReviewActions issue={issue} chefName={chefName} chefMerges={merging !== "person"} />
  );
  const done = lookups.data.statuses.find((status) => status.category === "done")?.name ?? "Done";
  const yours =
    merging === "person" ? <span>Merge or publish it, then move it to {done}.</span> : null;
  if (issue.review?.state === "accepted") {
    return (
      <Strip
        member={by}
        title={`${byName} approved this`}
        detail={
          <>
            {yours}
            {links}
          </>
        }
      >
        {reviewActions}
      </Strip>
    );
  }
  const rounds = reviewRoundsOf(space);
  if (!needsPersonReview(issue, { hasReviewer, rounds, merging })) {
    return (
      <Strip
        member={worker}
        mood="done"
        title="Waiting for a chef to review it"
        detail={
          <>
            <span>
              Round {issue.review?.round ?? 1} of {rounds}
            </span>
            {links}
          </>
        }
      >
        {reviewActions}
      </Strip>
    );
  }
  const title =
    issue.review?.state === "approved"
      ? `${byName} approved this. It's your call now`
      : issue.review?.state === "changes"
        ? `${byName} still wants changes after ${issue.review.round} rounds. It's your call`
        : `${worker?.displayName ?? "A chef"} is done with this. Have a look`;
  return (
    <Strip
      member={issue.review ? by : worker}
      mood={issue.review?.state === "changes" ? "stuck" : "done"}
      title={title}
      detail={
        <>
          {yours}
          {links}
        </>
      }
    >
      {reviewActions}
    </Strip>
  );
}
