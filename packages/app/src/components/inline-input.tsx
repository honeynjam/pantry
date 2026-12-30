"use client";

import { Input } from "@pantry/ui/components/input";
import { cn } from "@pantry/ui/lib/utils";
import { useState, type ComponentProps } from "react";

/**
 * A name that edits in place: looks like text until hovered or focused. Saves on Enter or blur when
 * it changed and isn't empty; Esc puts the old value back. The new name stays while it's saved, so
 * `onSave` returns when that's done; if it failed, the old one is back. A name that changed elsewhere while the
 * field had the focus isn't overwritten, unless something was typed.
 */
export function InlineInput({
  value,
  onSave,
  className,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange" | "defaultValue"> & {
  value: string;
  onSave: (next: string) => Promise<unknown>;
}) {
  const [draft, setDraft] = useState(value);
  const [before, setBefore] = useState(value);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState<{ name: string } | null>(null);
  const name = saving?.name ?? value;
  const shown = editing ? draft : name;

  function commit() {
    setEditing(false);
    const next = draft.trim();
    if (!next || next === name || draft === before) return;
    const mine = { name: next };
    setSaving(mine);
    const done = () => setSaving((current) => (current === mine ? null : current));
    onSave(next).then(done, done);
  }

  return (
    <Input
      value={shown}
      onFocus={() => {
        setDraft(name);
        setBefore(name);
        setEditing(true);
      }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          event.preventDefault();
          setDraft(name);
          setEditing(false);
          requestAnimationFrame(() => (event.target as HTMLInputElement).blur());
        }
      }}
      className={cn(
        "hover:border-input border-transparent bg-transparent shadow-none dark:bg-transparent",
        "focus-visible:bg-surface dark:focus-visible:bg-surface",
        className,
      )}
      {...props}
    />
  );
}
