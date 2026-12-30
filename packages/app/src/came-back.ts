/**
 * Whether someone came back to the page on screen: with `Esc`, or the browser's back and forward buttons. A list then
 * opens where they were (issues/list-place.ts). It's known from where the app itself goes: any other address is the
 * browser's doing. A `popstate` listener would be too late: the router draws the page inside its own.
 */
let opened: string | null = null;

/** The app goes to an address. */
export function goingTo(address: string, back = false) {
  opened = back ? null : spelled(address);
}

/** An address is on screen. */
export function arrivedAt(address: string) {
  if (opened !== spelled(address)) opened = null;
}

/** The page that's opening, before it's on screen. */
export const openingPath = () => opened?.split("?")[0] ?? window.location.pathname;

export const cameBackTo = (address: string) => opened !== spelled(address);

/** The browser and the app don't escape an address the same way. */
function spelled(address: string) {
  const [pathname, search] = address.split("#")[0]!.split("?");
  return `${pathname}?${new URLSearchParams(search).toString()}`;
}
