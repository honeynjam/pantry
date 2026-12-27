import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { StatusCategory } from "./rules";

/**
 * Keeps an issue's `run` and `review` honest when somebody changes the issue directly (moves it,
 * reassigns it) instead of through a chef's tools. Used by lib/issues.ts; no imports from it.
 */

/** Ends whatever run the issue carries and clears the marker. The chef finds out on its next call. */
export async function stopRun(ctx: MutationCtx, issue: Doc<"issues">) {
  if (!issue.run) return;
  const run = await ctx.db.get("runs", issue.run.id);
  if (run && run.state !== "finished" && run.state !== "released") {
    const now = Date.now();
    await ctx.db.patch("runs", run._id, { state: "released", endedAt: run.endedAt ?? now });
  }
  await ctx.db.patch("issues", issue._id, { run: undefined });
}

/** After a status change by anyone but the run itself: a run whose issue moved on is over. */
export async function stopRunAfterMove(
  ctx: MutationCtx,
  issue: Doc<"issues">,
  category: StatusCategory,
) {
  if (!issue.run) return;
  const holds = issue.run.kind === "review" ? "review" : "started";
  if (issue.run.state === "givenBack" || category !== holds) await stopRun(ctx, issue);
}

/**
 * Agent review across a status change. Coming back into review after "changes" is the next round;
 * leaving review drops the verdict. Issues no agent ever reviewed carry nothing.
 */
export function reviewAfterMove(
  issue: Doc<"issues">,
  from: StatusCategory | undefined,
  to: StatusCategory,
): { review?: Doc<"issues">["review"] } {
  if (!issue.review) return {};
  if (to !== "review") return { review: undefined };
  if (from === "review") return {};
  const { byId, round } = issue.review;
  return { review: { state: "waiting", round: round + 1, byId } };
}
