import * as React from "react";
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from "@pantry/ui/components/avatar";
import { ChefAvatar } from "@pantry/ui/components/pantry-avatar";
import type { ChefMood, PantryAvatarValue } from "@pantry/ui/lib/pantry-avatars";
import { cn } from "@pantry/ui/lib/utils";

export type AvatarPerson = {
  id?: string;
  name: string;
  avatarUrl?: string;
  /** Set for a chef: it shows as its mascot in a hat instead of a round photo or initials. */
  chef?: Pick<PantryAvatarValue, "shape" | "color">;
};

/** "Kris Example" → "KE"; "kris" → "K". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "?";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return `${first}${last}`.toUpperCase();
}

const TONES = ["sky", "violet", "teal", "amber", "rose", "green", "orchid"] as const;

/** The same person gets the same colour everywhere: picked from the name. */
export function personTone(name: string): (typeof TONES)[number] {
  let hash = 0;
  for (const char of name.trim().toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return TONES[hash % TONES.length] ?? "sky";
}

function PersonAvatar({
  person,
  size = "default",
  mood,
  className,
}: {
  person: AvatarPerson;
  size?: React.ComponentProps<typeof Avatar>["size"];
  /** What a chef is doing, for its eyes. Ignored for people. */
  mood?: ChefMood;
  className?: string;
}) {
  if (person.chef) {
    return (
      <ChefAvatar
        seed={person.name}
        look={person.chef}
        mood={mood}
        size={size}
        className={className}
      />
    );
  }
  return (
    <Avatar size={size} className={className}>
      {person.avatarUrl && <AvatarImage src={person.avatarUrl} alt="" />}
      <AvatarFallback
        style={{ "--avatar-tone": `var(--tone-${personTone(person.name)})` } as React.CSSProperties}
      >
        {/* Two letters don't fit 16px at a readable size. */}
        {size === "xs" ? initials(person.name)[0] : initials(person.name)}
      </AvatarFallback>
    </Avatar>
  );
}

/** Overlapping avatars with a "+N" counter after `max`. */
function AvatarStack({
  people,
  max = 3,
  size = "default",
  className,
}: {
  people: AvatarPerson[];
  max?: number;
  size?: React.ComponentProps<typeof Avatar>["size"];
  className?: string;
}) {
  const shown = people.slice(0, max);
  const hidden = people.length - shown.length;
  return (
    <AvatarGroup
      className={cn(className)}
      aria-label={people.map((person) => person.name).join(", ")}
    >
      {shown.map((person, index) => (
        <PersonAvatar key={person.id ?? `${person.name}-${index}`} person={person} size={size} />
      ))}
      {hidden > 0 && <AvatarGroupCount data-size={size}>+{hidden}</AvatarGroupCount>}
    </AvatarGroup>
  );
}

export { AvatarStack, PersonAvatar };
