"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  type AnchorHTMLAttributes,
  type ComponentType,
  type MouseEvent,
  type ReactNode,
} from "react";
import { arrivedAt, goingTo } from "./came-back";

export type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  children?: ReactNode;
};

/**
 * Routing is the host's job (Next.js on the web, a static router in Tauri later). Screens only
 * see this small interface, so packages/app never imports next/*.
 */
export type Navigation = {
  pathname: string;
  /** The query string, with its leading `?` (or ""). Filters live here. */
  search: string;
  /**
   * The query string at this moment. After a change it's ahead of `search`, which waits for the next render: work out
   * the next one from here, or a second quick click undoes the first.
   */
  currentSearch: () => string;
  /** The path at this moment. After a move it's ahead of `pathname`, which waits for the new page to be drawn. */
  currentPathname: () => string;
  /** `back`: to where someone came from. A list then opens where they were, and not at its top. */
  navigate: (to: string, options?: { replace?: boolean; back?: boolean }) => void;
  Link: ComponentType<LinkProps>;
};

const NavigationContext = createContext<Navigation | null>(null);
type StableNavigation = Pick<Navigation, "navigate" | "Link">;
const StableNavigationContext = createContext<StableNavigation | null>(null);

export function NavigationProvider({
  value,
  children,
}: {
  value: Navigation;
  children: ReactNode;
}) {
  const { navigate: go, Link, pathname, search } = value;
  const navigate = useCallback<Navigation["navigate"]>(
    (to, options) => {
      goingTo(to, options?.back);
      go(to, options);
    },
    [go],
  );
  useEffect(() => arrivedAt(pathname + search), [pathname, search]);
  const stable = useMemo(() => ({ navigate, Link }), [navigate, Link]);
  const navigation = useMemo(() => ({ ...value, navigate }), [value, navigate]);
  return (
    <StableNavigationContext value={stable}>
      <NavigationContext value={navigation}>{children}</NavigationContext>
    </StableNavigationContext>
  );
}

export function useNavigation(): Navigation {
  const value = useContext(NavigationContext);
  if (!value) throw new Error("useNavigation must be used inside <NavigationProvider>");
  return value;
}

/**
 * The part that never changes, for whatever links or moves but doesn't read the address. Rows and cards need this one:
 * with `useNavigation` a filter or a move draws all of them again.
 */
export function useStableNavigation(): StableNavigation {
  const value = useContext(StableNavigationContext);
  if (!value) throw new Error("useStableNavigation must be used inside <NavigationProvider>");
  return value;
}

/** A plain left click. Any other (a new tab or window, a download) is the browser's. */
const isPlainClick = (event: MouseEvent<HTMLAnchorElement>) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/** A link that moves inside the app, for hosts to use as their `Link`. */
export function AppLink({ href, onClick, ...props }: LinkProps) {
  const { navigate } = useStableNavigation();
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || !isPlainClick(event)) return;
        if (props.target && props.target !== "_self") return;
        event.preventDefault();
        navigate(href);
      }}
    />
  );
}

export {
  routes,
  screenAt,
  SETTINGS_SECTIONS,
  type ScreenAddress,
  type ScreenName,
  type SettingsSection,
} from "./routes";
