import { AppScreens } from "@pantry/app/screens/app-screens";
import type { ReactNode } from "react";

/**
 * Everything inside the app's shell. The address says which screen it is (`screenAt` in packages/app), and moves from
 * one to the next stay in the browser. A page here only brings the code of its own screen, so opening the app there
 * doesn't wait for a second download. Sign-in, setup, onboarding and the consent page stay outside: they don't need
 * the shell, and it's most of what the app weighs.
 */
export default function ScreensLayout({ children }: { children: ReactNode }) {
  return <AppScreens>{children}</AppScreens>;
}
