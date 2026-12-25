import type { Doc } from "@pantry/backend/dataModel";
import { SpaceTile } from "@pantry/ui/components/space-tile";
import {
  pickPantryAvatar,
  type AvatarColor,
  type PantryAvatarValue,
} from "@pantry/ui/lib/pantry-avatars";
import type { ComponentProps } from "react";

type SpaceLike = Pick<Doc<"spaces">, "key"> & Partial<Pick<Doc<"spaces">, "avatar" | "name">>;

/**
 * What a space stores for its look. Spaces used to show the whole mascot; now they show its colour on a
 * letter tile, and the mascots are the chefs. The shape is kept: a workspace's first chef starts from it.
 */
export function spaceLook(space: SpaceLike): PantryAvatarValue {
  if (space.avatar) return space.avatar;
  const { shape, color, expression } = pickPantryAvatar(space.key);
  return { shape, color, expression };
}

export const spaceColor = (space: SpaceLike): AvatarColor => spaceLook(space).color;

export function SpaceIcon({
  space,
  ...props
}: { space: SpaceLike } & Omit<ComponentProps<typeof SpaceTile>, "name" | "color">) {
  return <SpaceTile name={space.name ?? space.key} color={spaceColor(space)} {...props} />;
}
