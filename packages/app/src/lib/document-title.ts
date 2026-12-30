import { brand } from "@pantry/backend/brand";
import { useLayoutEffect } from "react";

/** Gives the browser tab this name until the returned function is called. */
export function holdDocumentTitle(name: string | null): () => void {
  const title = name ? `${name} · ${brand.name}` : brand.name;
  document.title = title;
  // On the web a page comes with a title of its own, the bare product name, and Next puts it in once the app has
  // started: after this, when a screen opens with what the device kept.
  const observer = new MutationObserver(() => {
    if (document.title === brand.name && title !== brand.name) document.title = title;
  });
  observer.observe(document.head, { childList: true, characterData: true, subtree: true });
  return () => {
    observer.disconnect();
    // Unless the next page (sign-in, setup) has set its own by now.
    if (document.title === title) document.title = brand.name;
  };
}

/**
 * What the browser tab says while this is on screen: "My issues · Pantry", or only the product's name. On the web, Next
 * reads the title out to screen readers on every move, so each screen needs its own.
 */
export function useDocumentTitle(name: string | null) {
  // A layout effect, so it lets go in the same step that brings the next page's title.
  useLayoutEffect(() => holdDocumentTitle(name), [name]);
}
