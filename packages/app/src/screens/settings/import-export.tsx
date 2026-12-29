"use client";

import { Button } from "@pantry/ui/components/button";
import { cn } from "@pantry/ui/lib/utils";
import { useConvex } from "convex/react";
import { ChevronRightIcon, DownloadIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BetaBadge } from "../../import/beta-badge";
import type { SourceId } from "../../import/engine";
import type { ImportFlow as ImportFlowComponent } from "../../import/import-flow";
import { SOURCE_LIST } from "../../import/source-list";
import { onDemand } from "../../lib/on-demand";
import type { WorkspaceData } from "../../shell/app-shell";
import { describeError } from "../form-error";
import { SettingsGroup, SettingsList, SettingsPanel } from "./parts";

type ImportFlow = typeof ImportFlowComponent;

/**
 * The import screens with every source's adapter and the CSV parser: 80 kB for something most people do once.
 * They load while somebody looks at the list of sources, so picking one opens it at once.
 */
const importer = onDemand("the importer", () =>
  import("../../import/import-flow").then((module) => module.ImportFlow),
);

/**
 * Settings → Import and export. Importing is owner only (it creates spaces and labels for everyone;
 * convex/imports.ts enforces it). Any member can export, since they can read all of it anyway.
 */
export function ImportExportSettings({ data }: { data: WorkspaceData }) {
  const isOwner = data.me.role === "owner";
  const [importing, setImporting] = useState<{ source: SourceId; Flow: ImportFlow } | null>(null);
  useEffect(() => {
    if (isOwner) importer.preload();
  }, [isOwner]);

  async function open(source: SourceId) {
    try {
      setImporting({ source, Flow: await importer.load() });
    } catch {
      toast.error("Couldn't load the importer. Check your connection and try again.");
    }
  }

  return (
    <SettingsPanel
      title="Import and export"
      description="Bring your issues in from another tracker or a spreadsheet, or download everything in this workspace."
    >
      {importing ? (
        <importing.Flow
          key={importing.source}
          data={data}
          source={importing.source}
          onClose={() => setImporting(null)}
        />
      ) : (
        <SettingsGroup title="Import">
          {isOwner ? (
            <SettingsList>
              {SOURCE_LIST.map((source) => (
                <li key={source.id}>
                  <button
                    type="button"
                    onClick={() => void open(source.id)}
                    className="group hover:bg-accent flex w-full items-center gap-3 px-4 py-3 text-left text-sm transition-colors duration-(--duration-instant)"
                  >
                    <SourceMark letter={MARKS[source.id]} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-foreground flex items-center gap-2">
                        {source.name}
                        {source.beta && <BetaBadge />}
                      </span>
                      <span className="text-muted-foreground text-xs">{source.howToExport}</span>
                    </span>
                    <ChevronRightIcon className="text-muted-foreground size-4" aria-hidden />
                  </button>
                </li>
              ))}
            </SettingsList>
          ) : (
            <p className="text-text-secondary text-sm text-pretty">
              Only the workspace owner can import, since an import creates spaces and labels for
              everyone.
            </p>
          )}
        </SettingsGroup>
      )}
      {!importing && <ExportGroup slug={data.workspace.slug} />}
    </SettingsPanel>
  );
}

const MARKS: Record<SourceId, string> = {
  linear: "L",
  asana: "A",
  shortcut: "S",
  jira: "J",
  csv: "CSV",
};

/** A stand-in for the source's logo: its initial. */
function SourceMark({ letter }: { letter: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "bg-surface-muted text-text-secondary flex size-8 shrink-0 items-center justify-center rounded-[9px] text-sm font-medium",
        letter.length > 1 && "text-2xs",
      )}
    >
      {letter}
    </span>
  );
}

function ExportGroup({ slug }: { slug: string }) {
  const convex = useConvex();
  const [busy, setBusy] = useState<null | "json" | "csv">(null);
  const [read, setRead] = useState(0);

  async function run(kind: "json" | "csv") {
    if (busy) return;
    setBusy(kind);
    setRead(0);
    try {
      const { collectExport, downloadText, exportFileName, issuesCsv } =
        await import("../../import/export");
      const data = await collectExport(convex, setRead);
      if (kind === "json") {
        downloadText(
          `${JSON.stringify(data, null, 2)}\n`,
          exportFileName(slug, "json"),
          "application/json",
        );
      } else {
        downloadText(issuesCsv(data), exportFileName(slug, "csv"), "text/csv;charset=utf-8");
      }
      toast.success(
        `Exported ${data.issues.length} ${data.issues.length === 1 ? "issue" : "issues"}.`,
      );
    } catch (err) {
      toast.error(describeError(err, "Couldn't export the workspace."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <SettingsGroup title="Export">
      <div className="border-border bg-surface flex flex-col gap-3 rounded-lg border p-4">
        <p className="text-text-secondary text-sm text-pretty">
          <span className="text-foreground">JSON</span> has everything as stored: spaces, projects,
          labels, statuses, members, context docs, issues with their sub-issues and comments, and
          activity. <span className="text-foreground">CSV</span> has one row per issue, for
          spreadsheets.
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            disabled={busy !== null}
            onClick={() => void run("json")}
            data-icon="inline-start"
          >
            <DownloadIcon />
            {busy === "json" ? "Exporting…" : "Download JSON"}
          </Button>
          <Button
            variant="secondary"
            disabled={busy !== null}
            onClick={() => void run("csv")}
            data-icon="inline-start"
          >
            <DownloadIcon />
            {busy === "csv" ? "Exporting…" : "Download issues CSV"}
          </Button>
          {busy && (
            <span className="text-muted-foreground tabular text-xs" aria-live="polite">
              {read} issues read
            </span>
          )}
        </div>
      </div>
    </SettingsGroup>
  );
}
