import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { requireMember } from "./lib/auth";
import { answerDecision, askDecision, withdrawDecision } from "./lib/decisions";
import { getIssue } from "./lib/issues";

/** Decisions in the app (spec "Chefs"). Asking is also an MCP tool; answering never is. */

export const ask = mutation({
  args: {
    issueId: v.id("issues"),
    question: v.string(),
    options: v.optional(v.array(v.object({ label: v.string(), detail: v.optional(v.string()) }))),
    recommended: v.optional(v.number()),
    forId: v.optional(v.id("members")),
  },
  handler: async (ctx, { issueId, ...input }) => {
    const me = await requireMember(ctx);
    const issue = await getIssue(ctx, me.workspaceId, issueId);
    return askDecision(ctx, { member: me, via: "app" }, issue, input);
  },
});

/** Pick an option, write an answer, or both. */
export const answer = mutation({
  args: {
    decisionId: v.id("decisions"),
    optionIndex: v.optional(v.number()),
    answer: v.optional(v.string()),
  },
  handler: async (ctx, { decisionId, ...input }) => {
    const me = await requireMember(ctx);
    await answerDecision(ctx, me, decisionId, input);
  },
});

/** Not needed any more: the issue stops waiting for it. */
export const withdraw = mutation({
  args: { decisionId: v.id("decisions") },
  handler: async (ctx, { decisionId }) => {
    const me = await requireMember(ctx);
    await withdrawDecision(ctx, { member: me, via: "app" }, decisionId);
  },
});
