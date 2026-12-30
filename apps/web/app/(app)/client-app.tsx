"use client";

import { NavigationProvider, PantryProviders, type LinkProps, type Navigation } from "@pantry/app";
import NextLink from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, type ReactNode } from "react";
import { getConvexUrl } from "@/lib/convex-env";
import { MissingConvexUrl } from "./missing-convex-url";

function Link({ href, ...props }: LinkProps) {
  return <NextLink href={href} {...props} />;
}

const currentSearch = () => window.location.search;

/** Client-only root for the app routes: Convex + Better Auth, and Next.js routing for packages/app. */
export default function ClientApp({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  // Filters are comma lists; keep them readable in links built from this.
  const params = useSearchParams().toString().replace(/%2C/gi, ",");
  const navigation = useMemo<Navigation>(
    () => ({
      pathname,
      search: params ? `?${params}` : "",
      currentSearch,
      navigate: (to, options) => {
        if (!options?.replace) return router.push(to);
        // Filters and grouping stay on the page, and it already has the issues: only the address changes. The router
        // would ask the server for the page first, and nothing on screen moves until that's back.
        if (to.split("?")[0] === window.location.pathname)
          window.history.replaceState(null, "", to);
        else router.replace(to, { scroll: false });
      },
      Link,
    }),
    [pathname, params, router],
  );

  const convexUrl = getConvexUrl();
  if (!convexUrl) return <MissingConvexUrl />;
  return (
    <PantryProviders convexUrl={convexUrl}>
      <NavigationProvider value={navigation}>{children}</NavigationProvider>
    </PantryProviders>
  );
}
