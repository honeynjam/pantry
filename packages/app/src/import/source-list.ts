import type { SourceId } from "./engine";

/** What Settings → Import and export says about a source before its importer has loaded. */
export type SourceInfo = {
  id: SourceId;
  name: string;
  /** Built from documentation and examples, not yet from customers' files. */
  beta: boolean;
  /** One line: where the export is. */
  howToExport: string;
};

/**
 * Every import source, in the order the list shows them. Apart from its adapter, which is loaded only when
 * somebody imports: this file mustn't import one.
 */
export const SOURCE_LIST: SourceInfo[] = [
  {
    id: "linear",
    name: "Linear",
    beta: false,
    howToExport: "In Linear: Settings → Import / Export → Export CSV.",
  },
  {
    id: "asana",
    name: "Asana",
    beta: true,
    howToExport:
      "In Asana: open the project, click the ⌄ next to its name → Export/Print → CSV. One file per project; add them all here.",
  },
  {
    id: "shortcut",
    name: "Shortcut",
    beta: true,
    howToExport:
      "In Shortcut: the Organization and Workspace dashboard (app.shortcut.com/organizations) → Export as CSV for everything, or Export as CSV on a Space, Epic or Iteration.",
  },
  {
    id: "jira",
    name: "Jira",
    beta: true,
    howToExport:
      "In Jira: Filters → Search work items, search for the issues (e.g. project = ENG), then Export → Export CSV (all fields).",
  },
  {
    id: "csv",
    name: "Other CSV",
    beta: false,
    howToExport:
      "Any CSV with a header row: ClickUp, Trello, Notion, a spreadsheet. You pick which column is the title, status, assignee and so on.",
  },
];

export const sourceInfo = (id: SourceId): SourceInfo =>
  SOURCE_LIST.find((source) => source.id === id)!;
