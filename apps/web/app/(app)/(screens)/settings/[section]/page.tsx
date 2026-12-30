"use client";

import { bringScreen } from "@pantry/app/screens/app-screens";
import { screen } from "@pantry/app/screens/settings/settings-page";

bringScreen("settings", screen);

/** Shown by the layout: see app/(app)/(screens)/layout.tsx. */
export default function Page() {
  return null;
}
