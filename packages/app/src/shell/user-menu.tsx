"use client";

import { PersonAvatar } from "@pantry/ui/components/avatar-stack";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@pantry/ui/components/dropdown-menu";
import { SidebarAccount } from "@pantry/ui/components/sidebar";
import { useTheme, type Theme } from "@pantry/ui/lib/theme";
import {
  ChevronsUpDownIcon,
  KeyRoundIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  RotateCcwIcon,
  SunIcon,
} from "lucide-react";
import { routes, useNavigation } from "../navigation";
import { useAuthClient, useLastVisit, useSignOut } from "../providers";

/** Footer button: who's signed in, theme choice, onboarding again and sign out. */
export function UserMenu({ displayName, isOwner }: { displayName: string; isOwner: boolean }) {
  const authClient = useAuthClient();
  const session = authClient.useSession();
  const { theme, setTheme } = useTheme();
  const { navigate } = useNavigation();
  const lastVisit = useLastVisit();
  const signOut = useSignOut();
  const email = session.data?.user.email ?? lastVisit.session()?.email;

  return (
    <DropdownMenu>
      <SidebarAccount
        render={<DropdownMenuTrigger />}
        avatar={<PersonAvatar person={{ name: displayName }} className="size-7" />}
        name={displayName}
        detail={email}
        icon={<ChevronsUpDownIcon />}
      />
      <DropdownMenuContent side="top" align="start" className="w-58">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={theme} onValueChange={(value) => setTheme(value as Theme)}>
            <DropdownMenuRadioItem value="system">
              <MonitorIcon />
              System
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="light">
              <SunIcon />
              Light
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark">
              <MoonIcon />
              Dark
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => navigate(routes.settings("tokens"))}>
          <KeyRoundIcon />
          API tokens
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate(routes.welcomeAgain)}>
          <RotateCcwIcon />
          {isOwner ? "Run setup again" : "Show onboarding"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={signOut}>
          <LogOutIcon />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
