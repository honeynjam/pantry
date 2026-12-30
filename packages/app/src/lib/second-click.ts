/** The longest a double click takes: what macOS and Windows start with. */
const DOUBLE_CLICK_MS = 500;
/** A finger doesn't come down on the same spot twice. */
const REACH_PX = 24;

/** The last click that did something. */
let last: { x: number; y: number; at: number } | undefined;
let ignoring = false;

/**
 * For an action that shows its result on the click and takes its own button away with it: a row leaves the list, a
 * dialog closes. The second click of a double click would hit whatever is under the pointer by then. In Needs you that
 * approves the next issue, which nobody has looked at. Call this before the action waits for anything.
 */
export function ignoreSecondClick() {
  ignoring = true;
}

function onPress(event: MouseEvent) {
  // From the keyboard. It goes to what has the focus, not to what slid under the pointer.
  if (event.detail === 0) return;
  const { clientX: x, clientY: y, timeStamp: at } = event;
  const second =
    event.detail > 1 ||
    // The taps of a finger may all count as the first.
    (last !== undefined &&
      at - last.at < DOUBLE_CLICK_MS &&
      Math.hypot(x - last.x, y - last.y) < REACH_PX);
  if (ignoring && second) {
    event.preventDefault();
    event.stopImmediatePropagation();
  } else if (event.type === "click") {
    ignoring = false;
    last = { x, y, at };
  }
}

// On the way down, so it comes before everything on the page. Menus open on mousedown already.
if (typeof window !== "undefined")
  for (const type of ["mousedown", "click"] as const) window.addEventListener(type, onPress, true);
