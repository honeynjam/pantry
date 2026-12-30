import { AppLink, type Navigation } from "@pantry/app";
import { useCallback, useMemo, useRef, useState } from "react";

/**
 * In-memory routing for the static build: Tauri serves one index.html, so there is no server to
 * resolve deep links. Enough for the spike; M5 can swap in a real client router behind the same
 * Navigation interface.
 */
export function useMemoryNavigation(initial = "/"): Navigation {
  const [pathname, setPathname] = useState(initial);
  // Where the app is going, before React has drawn it.
  const latest = useRef(initial);
  const go = useCallback((to: string) => {
    latest.current = to;
    setPathname(to);
  }, []);
  return useMemo<Navigation>(() => {
    const [path = "/", query] = pathname.split("?");
    return {
      pathname: path,
      search: query ? `?${query}` : "",
      currentSearch: () => {
        const now = latest.current.split("?")[1];
        return now ? `?${now}` : "";
      },
      currentPathname: () => latest.current.split("?")[0] || "/",
      navigate: go,
      Link: AppLink,
    };
  }, [pathname, go]);
}
