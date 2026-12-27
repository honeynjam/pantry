import { parseFilters, projectSearch, slug } from "../issues/filters";
import { routes } from "../routes";

/**
 * Where the user has been: `G then S` goes to the space you were last in, and going back from an
 * issue returns to the list (with its filters) you opened it from, or to the issue's project.
 * Per tab, in memory: a fresh tab starts from the first space.
 */

type Location = { pathname: string; search: string };

let lastSpaceKey: string | null = null;
/** The list, board or My issues that the issue on screen was opened from. */
let openedFrom: Location | null = null;

/** The space a path belongs to: `/spaces/PAN/board` → PAN, `/issues/PAN-42` → PAN. */
export function spaceKeyFromPath(pathname: string): string | null {
  const space = pathname.match(/^\/spaces\/([^/]+)/);
  if (space) return decodeURIComponent(space[1]!).toUpperCase();
  const issue = pathname.match(/^\/issues\/([A-Za-z][A-Za-z0-9]*)-\d+/);
  return issue ? issue[1]!.toUpperCase() : null;
}

export function rememberSpace(key: string | null) {
  if (key) lastSpaceKey = key;
}

export function lastSpace(): string | null {
  return lastSpaceKey;
}

/**
 * The shell calls this for every page. Issues keep the list they were opened from (also from one issue
 * to the next); any other page forgets it, so an issue opened from Home doesn't go back to an old list.
 */
export function rememberList(pathname: string, search: string) {
  if (pathname === routes.myIssues || /^\/spaces\/[^/]+(\/board)?$/.test(pathname))
    openedFrom = { pathname, search };
  else if (!pathname.startsWith("/issues/")) openedFrom = null;
}

const projectList = (spaceKey: string, project?: { name: string }) =>
  routes.space(spaceKey) + (project ? projectSearch(project) : "");

/**
 * Where `Esc` on an issue goes: the list or board it was opened from. Opened any other way (a link,
 * Home, search from another space), its project's list, or its space's when it has no project.
 */
export function backFromIssue(spaceKey: string, project?: { name: string }): string {
  if (
    openedFrom &&
    (openedFrom.pathname === routes.myIssues || spaceKeyFromPath(openedFrom.pathname) === spaceKey)
  )
    return openedFrom.pathname + openedFrom.search;
  return projectList(spaceKey, project);
}

/**
 * Where an issue's project in the header goes: the project's list, or the list or board it was opened
 * from if that shows just this project, so the view and its other filters are still there.
 */
export function projectFromIssue(spaceKey: string, project: { name: string }): string {
  if (openedFrom && spaceKeyFromPath(openedFrom.pathname) === spaceKey) {
    const [only, ...more] = parseFilters(openedFrom.search).project;
    if (only === slug(project.name) && more.length === 0)
      return openedFrom.pathname + openedFrom.search;
  }
  return projectList(spaceKey, project);
}
