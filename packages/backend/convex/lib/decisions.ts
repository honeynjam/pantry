import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { logActivity, type Actor } from "./activity";
import { fail, notFound } from "./errors";
import { isChef, isPerson, isTerminal } from "./rules";

/**
 * Decisions (spec "Chefs", PAN-7): a question on an issue that a person has to answer. The issue
 * carries `openDecisions`, so lists show it's waiting without reading this table. Anyone can ask,
 * agents included; only a person can answer, and only in the app.
 */

export const MAX_OPTIONS = 6;
const MAX_QUESTION = 4_000;
const MAX_LABEL = 120;
const MAX_DETAIL = 500;
const MAX_ANSWER = 4_000;
const MAX_OPEN = 10;
const ACTIVITY_TEXT = 140;

/** For the history: one short line, without the markdown for bold and code. */
const oneLine = (text: string) => {
  const line = text
    .replace(/\*\*|__|`/g, "")
    .trim()
    .replace(/\s+/g, " ");
  return line.length > ACTIVITY_TEXT ? `${line.slice(0, ACTIVITY_TEXT - 1).trimEnd()}…` : line;
};

export type AskInput = {
  question: string;
  options?: { label: string; detail?: string }[];
  /** Index into `options`. */
  recommended?: number;
  forId?: Id<"members">;
};

/** The person a question goes to: the one named, else the assignee, else whoever's agent is asking. */
async function askedPerson(
  ctx: QueryCtx,
  actor: Actor,
  issue: Doc<"issues">,
  forId: Id<"members"> | undefined,
): Promise<Id<"members">> {
  if (forId) {
    const person = await ctx.db.get("members", forId);
    if (!person || person.workspaceId !== issue.workspaceId) return notFound("Member");
    if (!isPerson(person)) fail("NOT_A_PERSON", "A decision is for a person, not a chef.");
    return person._id;
  }
  const assignee = issue.assigneeId ? await ctx.db.get("members", issue.assigneeId) : null;
  if (assignee) return isChef(assignee) ? assignee.chef.ownerId : assignee._id;
  return isChef(actor.member) ? actor.member.chef.ownerId : actor.member._id;
}

export async function askDecision(
  ctx: MutationCtx,
  actor: Actor,
  issue: Doc<"issues">,
  input: AskInput,
): Promise<Id<"decisions">> {
  if (isTerminal(issue.statusCategory)) fail("CLOSED", `${issue.key} is already closed.`);
  const question = input.question.trim();
  if (!question) fail("EMPTY", "Write the question first.");
  if (question.length > MAX_QUESTION)
    fail("TOO_LONG", `A question can be at most ${MAX_QUESTION.toLocaleString("en")} characters.`);
  const options = (input.options ?? [])
    .map((option) => ({ label: option.label.trim(), detail: option.detail?.trim() }))
    .filter((option) => option.label);
  if (options.length > MAX_OPTIONS) fail("TOO_MANY", `Give at most ${MAX_OPTIONS} options.`);
  for (const option of options) {
    if (option.label.length > MAX_LABEL || (option.detail?.length ?? 0) > MAX_DETAIL)
      fail("TOO_LONG", "Keep each option to a short label and a line of detail.");
  }
  if ((issue.openDecisions ?? 0) >= MAX_OPEN)
    fail("TOO_MANY", `${issue.key} already has ${MAX_OPEN} open questions.`);
  const recommended =
    input.recommended !== undefined && options[input.recommended] ? input.recommended : undefined;

  const decisionId = await ctx.db.insert("decisions", {
    workspaceId: issue.workspaceId,
    issueId: issue._id,
    askedById: actor.member._id,
    via: actor.via,
    forId: await askedPerson(ctx, actor, issue, input.forId),
    question,
    options: options.map(({ label, detail }) => (detail ? { label, detail } : { label })),
    ...(recommended !== undefined ? { recommended } : {}),
    state: "open",
  });
  // The chef that has the issue is the one asking: its run waits with it.
  const asksItself = issue.run?.chefId === actor.member._id && issue.run.state !== "givenBack";
  if (asksItself) {
    await ctx.db.patch("runs", issue.run!.id, { state: "waiting", updatedAt: Date.now() });
  }
  await ctx.db.patch("issues", issue._id, {
    openDecisions: (issue.openDecisions ?? 0) + 1,
    ...(asksItself ? { run: { ...issue.run!, state: "waiting" as const } } : {}),
    updatedAt: Date.now(),
  });
  await logActivity(ctx, actor, issue, "decision_asked", { to: oneLine(question) });
  return decisionId;
}

/** One fewer open question. When it was the last one, a chef waiting on the issue can carry on. */
async function closed(ctx: MutationCtx, issueId: Id<"issues">, next: "answered" | "running") {
  const issue = await ctx.db.get("issues", issueId);
  if (!issue) return;
  const left = Math.max(0, (issue.openDecisions ?? 0) - 1);
  const resume = left === 0 && issue.run?.state === "waiting";
  if (resume) await ctx.db.patch("runs", issue.run!.id, { state: next, updatedAt: Date.now() });
  await ctx.db.patch("issues", issueId, {
    openDecisions: left === 0 ? undefined : left,
    ...(resume ? { run: { ...issue.run!, state: next } } : {}),
    updatedAt: Date.now(),
  });
}

async function openDecision(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  decisionId: Id<"decisions">,
) {
  const decision = await ctx.db.get("decisions", decisionId);
  if (!decision || decision.workspaceId !== workspaceId) return notFound("Decision");
  if (decision.state !== "open") fail("CLOSED", "That question is already closed.");
  return decision;
}

/** The text of an answer: the option picked, what was written, or both. */
export function answerText(
  decision: Pick<Doc<"decisions">, "options" | "optionIndex" | "answer">,
): string {
  const picked =
    decision.optionIndex !== undefined ? decision.options[decision.optionIndex]?.label : undefined;
  return [picked, decision.answer].filter(Boolean).join(". ");
}

/** Any person in the workspace can answer, whoever it was addressed to. */
export async function answerDecision(
  ctx: MutationCtx,
  person: Doc<"members">,
  decisionId: Id<"decisions">,
  input: { optionIndex?: number; answer?: string },
) {
  const decision = await openDecision(ctx, person.workspaceId, decisionId);
  const answer = input.answer?.trim() || undefined;
  if (answer && answer.length > MAX_ANSWER)
    fail("TOO_LONG", `An answer can be at most ${MAX_ANSWER.toLocaleString("en")} characters.`);
  const optionIndex =
    input.optionIndex !== undefined && decision.options[input.optionIndex]
      ? input.optionIndex
      : undefined;
  if (optionIndex === undefined && !answer) fail("EMPTY", "Pick an option or write an answer.");
  const filled = {
    ...(optionIndex !== undefined ? { optionIndex } : {}),
    ...(answer ? { answer } : {}),
  };
  await ctx.db.patch("decisions", decision._id, {
    ...filled,
    state: "answered",
    closedById: person._id,
    closedAt: Date.now(),
  });
  await closed(ctx, decision.issueId, "answered");
  const issue = await ctx.db.get("issues", decision.issueId);
  if (issue)
    await logActivity(ctx, { member: person, via: "app" }, issue, "decision_answered", {
      from: oneLine(decision.question),
      to: oneLine(answerText({ options: decision.options, ...filled })),
    });
}

/** No longer needed. An agent withdraws only its own questions; a person can drop any. */
export async function withdrawDecision(
  ctx: MutationCtx,
  actor: Actor,
  decisionId: Id<"decisions">,
) {
  const decision = await openDecision(ctx, actor.member.workspaceId, decisionId);
  if (actor.via === "mcp" && decision.askedById !== actor.member._id)
    fail("NOT_YOURS", "You can only withdraw a question you asked.");
  await ctx.db.patch("decisions", decision._id, {
    state: "withdrawn",
    closedById: actor.member._id,
    closedAt: Date.now(),
  });
  await closed(ctx, decision.issueId, actor.via === "mcp" ? "running" : "answered");
  const issue = await ctx.db.get("issues", decision.issueId);
  if (issue)
    await logActivity(ctx, actor, issue, "decision_withdrawn", { to: oneLine(decision.question) });
}

export const decisionsOf = (ctx: QueryCtx, issueId: Id<"issues">) =>
  ctx.db
    .query("decisions")
    .withIndex("by_issue", (q) => q.eq("issueId", issueId))
    .collect();

/**
 * Drops an issue's open questions without a trace in the history: when it closes (nothing left to
 * decide), or only one asker's when that chef's run ends.
 */
export async function withdrawDecisionsOf(
  ctx: MutationCtx,
  issue: Doc<"issues">,
  askedById?: Id<"members">,
) {
  if (!issue.openDecisions) return;
  const open = (await decisionsOf(ctx, issue._id)).filter((row) => row.state === "open");
  const dropped = askedById ? open.filter((row) => row.askedById === askedById) : open;
  const now = Date.now();
  for (const row of dropped)
    await ctx.db.patch("decisions", row._id, { state: "withdrawn", closedAt: now });
  const left = open.length - dropped.length;
  await ctx.db.patch("issues", issue._id, { openDecisions: left === 0 ? undefined : left });
}
