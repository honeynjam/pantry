import { asana } from "./asana";
import { csvHeaders } from "./csv";
import type { SourceId } from "./engine";
import { jira } from "./jira";
import { linear } from "./linear";
import { other } from "./other";
import { shortcut } from "./shortcut";
import type { Adapter } from "./source";

const ADAPTERS: Record<SourceId, Adapter> = { linear, asana, shortcut, jira, csv: other };

export const adapterFor = (id: SourceId): Adapter => ADAPTERS[id];

/** The source whose export a file is, from its header row; "csv" when it's none of them. */
export function detectSource(text: string): SourceId {
  const headers = csvHeaders(text);
  return (
    Object.values(ADAPTERS).find((source) => source.id !== "csv" && source.detect(headers))?.id ??
    "csv"
  );
}
