import * as React from "react";
import { CircleUser, FileText, Plus, Search } from "lucide-react";
import { Badge } from "@pantry/ui/components/badge";
import { PersonAvatar } from "@pantry/ui/components/avatar-stack";
import { IssueKey } from "@pantry/ui/components/issue-key";
import { Kbd } from "@pantry/ui/components/kbd";
import { StatusGlyph } from "@pantry/ui/components/status-glyph";
import type { StatusCategory } from "@pantry/ui/lib/issue-meta";
import { cn } from "@pantry/ui/lib/utils";
import { brandName, issueKey, spaceKey } from "@/lib/content";
import { AppWindow, Mockup } from "./app-window";
import { AGENT_ISSUE, IssueCard, issues, people, STATUS_NAME, STATUS_ORDER } from "./mock-data";

/** Still pictures of the product, drawn with its own components. */

/** A muted stage; the picture on it runs off the bottom edge. */
function Stage({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "bg-surface-muted h-80 overflow-hidden rounded-2xl px-5 pt-6 sm:px-10 sm:pt-10",
        className,
      )}
    >
      <div className="border-border bg-page h-full overflow-hidden rounded-t-xl border border-b-0">
        {children}
      </div>
    </div>
  );
}

export function BriefPicture() {
  return (
    <Mockup label="A space’s context doc in Markdown: the stack, the conventions and what not to touch.">
      <Stage>
        <div className="border-border-subtle text-muted-foreground flex h-10 items-center gap-2 border-b px-4 text-xs">
          <FileText className="size-3.5" />
          Context doc
          <span className="tabular ml-auto">{spaceKey}</span>
        </div>
        <div className="space-y-4 p-4 text-sm sm:px-5">
          <BriefSection title="Stack" lines={["Next.js, Convex and Tailwind", "pnpm, never npm"]} />
          <BriefSection
            title="Conventions"
            lines={["Run pnpm check before you finish", "Add a test for every bug you fix"]}
          />
          <BriefSection
            title="Don’t touch"
            lines={["The billing folder", "Published migrations"]}
          />
        </div>
      </Stage>
    </Mockup>
  );
}

function BriefSection({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div>
      <p className="text-foreground text-lg font-medium">{title}</p>
      <ul className="text-text-secondary mt-1 list-disc space-y-1 pl-4">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

export function RecordPicture() {
  return (
    <Mockup
      label={`The activity on ${issueKey(AGENT_ISSUE)}: Leo Park created it. Ana Ruiz’s agent moved it to In Progress, commented and moved it to In Review, each tagged via MCP.`}
    >
      <Stage>
        <div className="space-y-3.5 p-4 text-xs sm:px-5">
          <p className="text-foreground text-sm font-medium">Activity</p>
          <Event person={people.leo} time="Yesterday">
            created the issue
          </Event>
          <Event person={people.ana} time="9 min. ago" agent>
            moved it to <Status status="started" />
          </Event>
          <div className="border-border rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <PersonAvatar person={people.ana} size="xs" />
              <span className="text-foreground font-medium">{people.ana.name}</span>
              <Badge variant="outline">via MCP</Badge>
            </div>
            <p className="text-foreground mt-2 text-sm">
              Typing a full key now puts that issue first. I added 6 tests and they all pass.
            </p>
          </div>
          <Event person={people.ana} time="2 min. ago" agent>
            moved it to <Status status="review" />
          </Event>
        </div>
      </Stage>
    </Mockup>
  );
}

function Status({ status }: { status: StatusCategory }) {
  return <span className="text-foreground font-medium">{STATUS_NAME[status]}</span>;
}

function Event({
  person,
  time,
  agent,
  children,
}: {
  person: { name: string };
  time: string;
  agent?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="text-muted-foreground flex items-center gap-2">
      <PersonAvatar person={person} size="xs" />
      <span className="truncate">
        <span className="text-foreground font-medium">
          {person.name.split(" ")[0]}
          <span className="max-sm:hidden"> {person.name.split(" ").slice(1).join(" ")}</span>
        </span>{" "}
        {children}
      </span>
      {agent && <Badge variant="outline">via MCP</Badge>}
      <span className="ml-auto shrink-0 max-sm:hidden">{time}</span>
    </div>
  );
}

export function BoardPicture() {
  return (
    <Mockup
      label={`${brandName}'s board: issues as cards in Todo, In Progress, In Review and Done, with spaces for products and clients in the sidebar.`}
    >
      <AppWindow view="board" className="h-[28rem]">
        <div className="flex h-full gap-3 overflow-hidden px-3 sm:px-4">
          {STATUS_ORDER.map((status) => {
            const cards = issues.filter((issue) => issue.status === status);
            return (
              <div
                key={status}
                className="flex w-60 shrink-0 flex-col lg:w-auto lg:flex-1 lg:basis-0"
              >
                <div className="flex h-10 shrink-0 items-center gap-2 px-3 text-sm">
                  <StatusGlyph category={status} />
                  <span className="truncate font-medium">{STATUS_NAME[status]}</span>
                  <span className="text-muted-foreground tabular">{cards.length}</span>
                </div>
                <div className="bg-lane min-h-0 flex-1 space-y-2 overflow-hidden rounded-t-[22px] p-2">
                  {cards.map((issue) => (
                    <IssueCard key={issue.n} issue={issue} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </AppWindow>
    </Mockup>
  );
}

const QUERY = "issue";

export function PalettePicture() {
  return (
    <Mockup label="The command palette: typing “issue” finds three issues by title, My issues and the New issue action.">
      <div className="bg-surface-muted flex items-center justify-center rounded-2xl px-5 py-10 sm:px-10 sm:py-16">
        <div className="bg-popover shadow-overlay w-full max-w-md overflow-hidden rounded-xl text-sm">
          <div className="border-border-subtle flex h-12 items-center gap-2.5 border-b px-4">
            <Search className="text-muted-foreground size-4" />
            <span>{QUERY}</span>
            <span className="bg-brand -ml-2 h-4 w-px" />
          </div>
          <div className="p-1.5">
            <PaletteGroup label="Issues" />
            {[31, 36, 45].map((n, index) => {
              const issue = issues.find((row) => row.n === n)!;
              return (
                <PaletteRow
                  key={n}
                  active={index === 0}
                  icon={<StatusGlyph category={issue.status} />}
                >
                  <IssueKey value={issueKey(n)} className="w-12 shrink-0" />
                  <Match text={issue.title} />
                </PaletteRow>
              );
            })}
            <PaletteGroup label="Navigation" />
            <PaletteRow icon={<CircleUser className="size-4" />}>
              <Match text="Go to My issues" />
              <span className="text-2xs text-muted-foreground ml-auto flex items-center gap-1">
                <Kbd>G</Kbd> then <Kbd>I</Kbd>
              </span>
            </PaletteRow>
            <PaletteGroup label="Actions" />
            <PaletteRow icon={<Plus className="size-4" />}>
              <Match text="New issue" />
              <Kbd className="ml-auto">C</Kbd>
            </PaletteRow>
          </div>
          <div className="border-border-subtle text-muted-foreground flex h-10 items-center gap-3 border-t px-4 text-xs">
            <span className="flex items-center gap-1.5">
              <Kbd>↵</Kbd> to open
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>Esc</Kbd> to clear
            </span>
          </div>
        </div>
      </div>
    </Mockup>
  );
}

/** A result's text with the typed letters picked out, as the app does. */
function Match({ text }: { text: string }) {
  const at = text.toLowerCase().indexOf(QUERY);
  return (
    <span className="truncate">
      {text.slice(0, at)}
      <span className="text-foreground font-medium">{text.slice(at, at + QUERY.length)}</span>
      {text.slice(at + QUERY.length)}
    </span>
  );
}

function PaletteGroup({ label }: { label: string }) {
  return <p className="text-muted-foreground px-2.5 pt-2.5 pb-1 text-xs">{label}</p>;
}

function PaletteRow({
  icon,
  active,
  children,
}: {
  icon: React.ReactNode;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "text-text-secondary flex h-9 items-center gap-2.5 rounded-sm px-2.5",
        active && "bg-selected text-link",
      )}
    >
      <span className="flex w-4 shrink-0 justify-center">{icon}</span>
      {children}
    </div>
  );
}
