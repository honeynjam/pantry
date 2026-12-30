"use client";

import {
  AppLink,
  NavigationProvider,
  onPartMissing,
  PantryProviders,
  screenAt,
  type LinkProps,
  type Navigation,
} from "@pantry/app";
import NextLink from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, type ReactNode } from "react";
import { getConvexUrl } from "@/lib/convex-env";
import { MissingConvexUrl } from "./missing-convex-url";
import { followVersions, goTo } from "./navigate";

/** The app's own screens need nothing from the server, so there's nothing for Next to fetch ahead. */
function Link({ href, ...props }: LinkProps) {
  return screenAt(href) ? <AppLink href={href} {...props} /> : <NextLink href={href} {...props} />;
}

const currentSearch = () => window.location.search;
const currentPathname = () => window.location.pathname;

/** Client-only root for the app routes: Convex + Better Auth, and Next.js routing for packages/app. */
export default function ClientApp({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  // Filters are comma lists; keep them readable in links built from this.
  const params = useSearchParams().toString().replace(/%2C/gi, ",");
  const navigate = useCallback<Navigation["navigate"]>(
    (to, options) => goTo(router, to, options?.replace),
    [router],
  );
  const navigation = useMemo<Navigation>(
    () => ({
      pathname,
      search: params ? `?${params}` : "",
      currentSearch,
      currentPathname,
      navigate,
      Link,
    }),
    [pathname, params, navigate],
  );
  useEffect(() => followVersions(onPartMissing), []);

  const convexUrl = getConvexUrl();
  if (!convexUrl) return <MissingConvexUrl />;
  return (
    <PantryProviders convexUrl={convexUrl}>
      <NavigationProvider value={navigation}>{children}</NavigationProvider>
    </PantryProviders>
  );
}
