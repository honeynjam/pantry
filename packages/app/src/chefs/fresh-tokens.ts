import type { Id } from "@pantry/backend/dataModel";

export type FreshToken = {
  token: string;
  /** It replaces one that may already be set up somewhere, so the command has to clear that first. */
  renewed: boolean;
  /** Its setup has been opened, so it doesn't open by itself again. */
  shown?: boolean;
};

/**
 * Tokens made in this tab. The server keeps only a hash, so this is the one place a chef's setup command can
 * get its token from: in memory only, gone with the tab. It lets you leave the chef's page and come back
 * before you've pasted the command.
 */
const tokens = new Map<Id<"members">, FreshToken>();

export const freshToken = (chefId: Id<"members">) => tokens.get(chefId) ?? null;
export const keepFreshToken = (chefId: Id<"members">, fresh: FreshToken) =>
  void tokens.set(chefId, fresh);
export const dropFreshToken = (chefId: Id<"members">) => void tokens.delete(chefId);
