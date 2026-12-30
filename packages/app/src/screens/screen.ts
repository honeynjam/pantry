import type { ComponentType } from "react";
import type { ScreenAddress, ScreenName } from "../routes";
import type { WorkspaceData } from "../shell/app-shell";

export type ScreenProps<Name extends ScreenName> = { data: WorkspaceData; at: ScreenAddress<Name> };

/**
 * One screen of the app. The shell around it (sidebar, header, dialogs) stays mounted from one screen to the next, so a
 * screen only brings what's different: see app-screens.tsx.
 */
export type Screen<Name extends ScreenName> = {
  /** Left side of the header. Also says what the browser tab is called (`useDocumentTitle`). */
  Title: ComponentType<ScreenProps<Name>>;
  /** Right side of the header: view switch, people, page actions. */
  Actions?: ComponentType<ScreenProps<Name>>;
  Body: ComponentType<ScreenProps<Name>>;
};
