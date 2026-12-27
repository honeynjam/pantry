import type { Id } from "@pantry/backend/dataModel";

/**
 * Tokens made in this tab. The server keeps only a hash, so this is the one place a chef's setup command can
 * get its token from: in memory only, gone with the tab. It lets you leave the chef's page and come back
 * before you've pasted the command.
 */
const tokens = new Map<Id<"members">, string>();

export const freshToken = (chefId: Id<"members">) => tokens.get(chefId) ?? null;
export const keepFreshToken = (chefId: Id<"members">, token: string) =>
  void tokens.set(chefId, token);
export const dropFreshToken = (chefId: Id<"members">) => void tokens.delete(chefId);
