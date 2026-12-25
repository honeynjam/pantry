import type { Doc, Id } from "@pantry/backend/dataModel";
import { isActiveChef, isChef, isPerson, type Chef } from "@pantry/backend/rules";
import type { AvatarPerson } from "@pantry/ui/components/avatar-stack";

type Member = Doc<"members">;

/** A member as the avatar components take them: a photo or initials, or a chef's mascot. */
export function personOf(member: Member | null | undefined): AvatarPerson {
  if (!member) return { name: "?" };
  return {
    id: member._id,
    name: member.displayName,
    ...(member.avatarUrl ? { avatarUrl: member.avatarUrl } : {}),
    ...(member.chef ? { chef: member.chef.avatar } : {}),
  };
}

/** The people of the workspace, without its chefs. */
export const people = (members: readonly Member[]) => members.filter(isPerson);

/** Whether the workspace uses chefs (Settings → General). When it doesn't, nothing in the app mentions them. */
export const usesChefs = (data: { workspace: Pick<Doc<"workspaces">, "chefs"> }) =>
  data.workspace.chefs === true;

/** The chefs still at work, in the order they were created. */
export const activeChefs = (members: readonly Member[]): Chef[] => members.filter(isActiveChef);

/**
 * Who an issue can be given to: people first, then chefs that do work (a reviewer takes none). With `spaceId`, only the chefs that work in
 * that space (the server refuses the others).
 */
export function assignees(
  members: readonly Member[],
  chefSpaces: readonly { chefId: Id<"members">; spaceId: Id<"spaces"> }[],
  spaceId?: Id<"spaces">,
): Member[] {
  // `chefSpaces` is empty while chefs are turned off, so none is offered then.
  const works = (chef: Member) =>
    chefSpaces.some(
      (row) => row.chefId === chef._id && (spaceId === undefined || row.spaceId === spaceId),
    );
  return [
    ...people(members),
    ...activeChefs(members).filter((chef) => chef.chef.does === "work" && works(chef)),
  ];
}

export { isChef };
