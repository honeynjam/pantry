"use client";

// Client-only React screens, hooks and providers. No next/* imports: this package must build
// statically for Tauri (M5). Hosts provide routing through NavigationProvider.
export {
  AppLink,
  NavigationProvider,
  routes,
  screenAt,
  SETTINGS_SECTIONS,
  type LinkProps,
  type Navigation,
  type SettingsSection,
} from "./navigation";
export { onPartMissing } from "./lib/on-demand";
export { isSending } from "./lib/unsent";
export { PantryProviders, useAuthClient } from "./providers";
export { createPantryAuthClient, type PantryAuthClient } from "./auth-client";
export { EntryGate, useEntryState, type EntryState } from "./entry";
export { deriveEntryState, type SetupStatus } from "./entry-state";
export { SignInPage } from "./screens/sign-in";
export { SignUpPage } from "./screens/sign-up";
export { SetupPage } from "./screens/setup";
export { AppScreens, bringScreen } from "./screens/app-screens";
export { LoadingScreen } from "./screens/loading";
export { WelcomePage } from "./screens/welcome";
