import { brand } from "@pantry/backend/brand";
import { useEffect } from "react";

/**
 * What the browser tab says while this is on screen: "My issues · Pantry", or only the product's name. On the web, Next
 * reads the title out to screen readers on every move, so each screen needs its own.
 */
export function useDocumentTitle(name: string | null) {
  useEffect(() => {
    const title = name ? `${name} · ${brand.name}` : brand.name;
    document.title = title;
    return () => {
      // Unless the next page (sign-in, setup) has set its own by now.
      if (document.title === title) document.title = brand.name;
    };
  }, [name]);
}
