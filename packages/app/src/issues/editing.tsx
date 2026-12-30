"use client";

import { createContext, useContext, type ReactNode } from "react";
import { toast } from "sonner";

const Allowed = createContext(true);

/**
 * Whether issues may be changed here. A page that opens from what this device kept (use-kept-query.ts) shows an old
 * copy until the live one is there. A save overwrites without looking, so a change made on it could wipe something
 * newer: until then everything that changes an issue is off. Reading, links, filters and copying go on as usual.
 */
export function Editing({ allowed, children }: { allowed: boolean; children: ReactNode }) {
  return <Allowed value={allowed}>{children}</Allowed>;
}

export const useCanEdit = () => useContext(Allowed);

/**
 * Around buttons and fields that change an issue: off all at once while it can't be, without drawing any of them
 * again (a list has thousands). Apart from a button with a border they look the same, because it's nearly always over
 * before anyone sees it. What isn't a form control (the editor, dragging, menus, keys) asks `useCanEdit`.
 */
export function EditControls({ children }: { children: ReactNode }) {
  return (
    <fieldset
      disabled={!useCanEdit()}
      role="presentation"
      data-slot="edit-controls"
      className="contents"
    >
      {children}
    </fieldset>
  );
}

/** What a key says that would change an issue. A button that's off says it by itself. */
export function sayNotYet() {
  toast("Not up to date yet", {
    id: "not-up-to-date",
    description: "You can change issues again once Pantry has the latest version.",
  });
}
