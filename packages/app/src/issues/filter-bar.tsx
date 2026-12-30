"use client";

import { PersonAvatar } from "@pantry/ui/components/avatar-stack";
import { Button } from "@pantry/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@pantry/ui/components/dropdown-menu";
import { Kbd } from "@pantry/ui/components/kbd";
import { PriorityGlyph } from "@pantry/ui/components/priority-glyph";
import { StatusGlyph } from "@pantry/ui/components/status-glyph";
import { PRIORITIES, PRIORITY_LABEL, resolveLabelColor } from "@pantry/ui/lib/issue-meta";
import { cn } from "@pantry/ui/lib/utils";
import type { Project } from "@pantry/backend/model";
import {
  CircleDashedIcon,
  CircleUserRoundIcon,
  LayersIcon,
  SearchIcon,
  SignalHighIcon,
  TagIcon,
  UserRoundIcon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigation } from "../navigation";
import { useShortcut, useShortcutScope } from "../use-shortcuts";
import {
  EMPTY_FILTERS,
  activeFilters,
  parseFilters,
  serializeFilters,
  toggleValue,
  type AssigneeFilter,
  slug,
  type FilterFacet,
  type Filters,
} from "./filters";
import { projectColor } from "../shell/space-color";
import { statusColor, type Lookups } from "./lookups";
import { personOf } from "../lib/people";

const URL_DEBOUNCE_MS = 250;

/**
 * Filters from the URL, with the title text applied as you type (the URL catches up a moment
 * later, so typing doesn't push a navigation per key).
 */
export function useIssueFilters() {
  const { pathname, search, currentSearch, navigate } = useNavigation();
  const fromUrl = useMemo(() => parseFilters(search), [search]);
  const [draft, setDraft] = useState(fromUrl.q);
  // The title text we last put in the URL. A URL change we didn't make (back/forward, a link)
  // replaces the draft; our own debounced write doesn't, so typing on isn't cut short.
  const [written, setWritten] = useState(fromUrl.q);
  const [seenSearch, setSeenSearch] = useState(search);
  if (seenSearch !== search) {
    setSeenSearch(search);
    if (fromUrl.q !== written) {
      setWritten(fromUrl.q);
      setDraft(fromUrl.q);
    }
  }

  const write = useCallback(
    (change: (now: Filters) => Filters) => {
      const now = currentSearch();
      const next = change(parseFilters(now));
      setWritten(next.q);
      const to = serializeFilters(next, now);
      if (to !== now) navigate(pathname + to, { replace: true });
    },
    [pathname, currentSearch, navigate],
  );

  useEffect(() => {
    if (draft.trim() === fromUrl.q.trim()) return;
    const timer = setTimeout(() => write((now) => ({ ...now, q: draft.trim() })), URL_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, fromUrl, write]);

  const filters = useMemo(() => ({ ...fromUrl, q: draft }), [fromUrl, draft]);
  /** Takes a change, not a value: `filters` may be a click behind. */
  const setFilters = useCallback(
    (change: (now: Filters) => Filters) =>
      write((now) => {
        const next = change({ ...now, q: draft });
        setDraft(next.q);
        return { ...next, q: next.q.trim() };
      }),
    [draft, write],
  );
  return { filters, setFilters, setTitle: setDraft };
}

/** The title filter (`/` focuses it): the search field at the right of the toolbar. */
export function TitleFilter({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (text: string) => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  useShortcutScope("list");
  useShortcut("search", "list", () => {
    input.current?.focus();
    input.current?.select();
  });
  return (
    <label
      className={cn(
        "border-border bg-surface text-muted-foreground h-control hover:border-border-strong focus-within:border-brand! flex w-44 min-w-0 items-center gap-2 rounded-[13px] border pr-1.5 pl-2.5 text-sm transition-[border-color] duration-(--duration-fast) max-md:flex-1 min-[104rem]:w-52",
        className,
      )}
    >
      <SearchIcon className="size-4 shrink-0" aria-hidden />
      <input
        ref={input}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            // Esc clears the text first, then leaves the field (back to J/K).
            if (value) onChange("");
            else event.currentTarget.blur();
          } else if (event.key === "Enter") {
            event.currentTarget.blur();
          }
        }}
        placeholder="Filter by title"
        aria-label="Filter by title"
        aria-keyshortcuts="/"
        className="text-foreground placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-(length:--text-field) outline-none"
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear the title filter"
          onClick={() => onChange("")}
          className="hover:bg-accent hover:text-foreground flex size-5 items-center justify-center rounded-xs"
        >
          <XIcon className="size-3.5" />
        </button>
      ) : (
        <Kbd aria-hidden className="mr-0.5 pointer-coarse:hidden">
          /
        </Kbd>
      )}
    </label>
  );
}

/**
 * The filters above the list and board: one outlined menu per facet. A facet in use turns blue, says what it
 * holds ("Priority: Urgent") and gets its own clear button.
 */
export function FilterBar({
  filters,
  setFilters,
  lookups,
  facets = ["status", "assignee", "label", "priority"],
  projects = [],
}: {
  filters: Filters;
  setFilters: (change: (now: Filters) => Filters) => void;
  lookups: Lookups;
  facets?: FilterFacet[];
  /** The space's projects, for the project facet. */
  projects?: Project[];
}) {
  const { data } = lookups;
  const toggle = <F extends FilterFacet>(facet: F, value: Filters[F][number]) =>
    setFilters((now) => toggleValue(now, facet, value));
  const clearFacet = (facet: FilterFacet) => setFilters((now) => ({ ...now, [facet]: [] }));

  return (
    <div
      role="group"
      aria-label="Filters"
      // Phones: one row that scrolls sideways, so filters never push the list off the screen.
      className="no-scrollbar max-md:px-page flex min-w-0 items-center gap-1.5 max-md:-mx-(--page-gutter) max-md:w-[calc(100%+2*var(--page-gutter))] max-md:shrink-0 max-md:overflow-x-auto md:flex-wrap"
    >
      {facets.includes("status") && (
        <Facet
          label="Status"
          icon={<CircleDashedIcon />}
          active={filters.status.length}
          summary={summary(
            filters.status.map(
              (value) => data.statuses.find((row) => slug(row.name) === value)?.name,
            ),
          )}
          onClear={() => clearFacet("status")}
        >
          {data.statuses.map((status) => (
            <DropdownMenuCheckboxItem
              key={status._id}
              checked={filters.status.includes(slug(status.name))}
              onCheckedChange={() => toggle("status", slug(status.name))}
              closeOnClick={false}
            >
              <StatusGlyph category={status.category} color={statusColor(status)} />
              {status.name}
            </DropdownMenuCheckboxItem>
          ))}
        </Facet>
      )}

      {facets.includes("assignee") && (
        <Facet
          label="Assignee"
          icon={<CircleUserRoundIcon />}
          active={filters.assignee.length}
          summary={summary(
            filters.assignee.map((value) =>
              value === "me"
                ? "Me"
                : value === "none"
                  ? "No assignee"
                  : data.members.find((row) => row._id === value)?.displayName,
            ),
          )}
          onClear={() => clearFacet("assignee")}
        >
          {(
            [
              {
                value: "me",
                name: "Me",
                icon: <PersonAvatar person={personOf(data.me)} size="xs" />,
              },
              { value: "none", name: "No assignee", icon: <UserRoundIcon /> },
              ...lookups
                .assignees()
                .filter((member) => member._id !== data.me._id)
                .map((member) => ({
                  value: member._id as AssigneeFilter,
                  name: member.displayName,
                  icon: <PersonAvatar person={personOf(member)} size="xs" />,
                })),
            ] satisfies { value: AssigneeFilter; name: string; icon: ReactNode }[]
          ).map((option) => (
            <DropdownMenuCheckboxItem
              key={option.value}
              checked={filters.assignee.includes(option.value)}
              onCheckedChange={() => toggle("assignee", option.value)}
              closeOnClick={false}
            >
              {option.icon}
              <span className="truncate">{option.name}</span>
            </DropdownMenuCheckboxItem>
          ))}
        </Facet>
      )}

      {facets.includes("label") && (
        <Facet
          label="Label"
          icon={<TagIcon />}
          active={filters.label.length}
          summary={summary(
            filters.label.map((value) => data.labels.find((row) => slug(row.name) === value)?.name),
          )}
          onClear={() => clearFacet("label")}
        >
          {data.labels.length === 0 && (
            <div className="text-muted-foreground px-2.5 py-1.5 text-sm">No labels yet.</div>
          )}
          {[...data.labels]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((label) => (
              <DropdownMenuCheckboxItem
                key={label._id}
                checked={filters.label.includes(slug(label.name))}
                onCheckedChange={() => toggle("label", slug(label.name))}
                closeOnClick={false}
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: resolveLabelColor(label.color) }}
                  aria-hidden
                />
                <span className="truncate">{label.name}</span>
              </DropdownMenuCheckboxItem>
            ))}
        </Facet>
      )}

      {facets.includes("priority") && (
        <Facet
          label="Priority"
          icon={<SignalHighIcon />}
          active={filters.priority.length}
          summary={summary(filters.priority.map((priority) => PRIORITY_LABEL[priority]))}
          onClear={() => clearFacet("priority")}
        >
          {/* Urgent first, "No priority" last: the order you scan in. */}
          {[...PRIORITIES.slice(1), 0 as const].map((priority) => (
            <DropdownMenuCheckboxItem
              key={priority}
              checked={filters.priority.includes(priority)}
              onCheckedChange={() => toggle("priority", priority)}
              closeOnClick={false}
            >
              <PriorityGlyph priority={priority} />
              {PRIORITY_LABEL[priority]}
            </DropdownMenuCheckboxItem>
          ))}
        </Facet>
      )}

      {facets.includes("project") && (
        <Facet
          label="Project"
          icon={<LayersIcon />}
          active={filters.project.length}
          summary={summary(
            filters.project.map((value) =>
              value === "none"
                ? "No project"
                : projects.find((row) => slug(row.name) === value)?.name,
            ),
          )}
          onClear={() => clearFacet("project")}
        >
          {[
            ...projects.map((project) => ({
              value: slug(project.name),
              name: project.name,
              project,
            })),
            { value: "none", name: "No project", project: null },
          ].map((option) => (
            <DropdownMenuCheckboxItem
              key={option.value}
              checked={filters.project.includes(option.value)}
              onCheckedChange={() => toggle("project", option.value)}
              closeOnClick={false}
            >
              {option.project ? (
                <span
                  className="size-2 shrink-0 rounded-[2px]"
                  style={{ background: projectColor(option.project) }}
                  aria-hidden
                />
              ) : (
                <LayersIcon />
              )}
              <span className="truncate">{option.name}</span>
            </DropdownMenuCheckboxItem>
          ))}
        </Facet>
      )}

      {/* One filter in use has its own clear button; this one clears several at once. */}
      {activeFilters(filters) > 1 && (
        <Button variant="ghost" onClick={() => setFilters(() => EMPTY_FILTERS)}>
          Clear all
        </Button>
      )}
    </div>
  );
}

/** "Todo", "Todo, In Progress", or "3 selected". */
function summary(names: Array<string | undefined>): string {
  const known = names.filter((name): name is string => Boolean(name));
  if (known.length === 0) return "";
  return known.length <= 2 ? known.join(", ") : `${known.length} selected`;
}

function Facet({
  label,
  icon,
  active,
  summary: text,
  onClear,
  children,
}: {
  label: string;
  icon: ReactNode;
  active: number;
  summary: string;
  onClear: () => void;
  children: ReactNode;
}) {
  const on = active > 0;
  return (
    <span
      className={cn(
        "h-control flex shrink-0 items-center overflow-hidden rounded-[13px] border transition-colors duration-(--duration-fast)",
        on
          ? "bg-selected border-[color-mix(in_oklab,var(--accent)_36%,var(--border))]"
          : "border-border bg-surface",
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            "flex h-full max-w-64 cursor-default items-center gap-2 rounded-[12px]! px-2.5 text-sm font-medium transition-colors duration-(--duration-instant)",
            "hover:bg-accent aria-expanded:bg-accent [--focus-outline-offset:-2px]",
            "[&>svg]:size-4 [&>svg]:shrink-0",
            on ? "text-link pr-1.5" : "text-foreground [&>svg]:text-text-secondary",
          )}
          aria-label={
            on
              ? `${label}: ${text}. Change the ${label.toLowerCase()} filter`
              : `Filter by ${label.toLowerCase()}`
          }
        >
          {icon}
          <span className="truncate">
            {/* The icon says which facet it is; the name joins it where there's room. */}
            {on && (
              <span className={cn(!text.endsWith("selected") && "max-[104rem]:hidden")}>
                {label}:{" "}
              </span>
            )}
            {on ? text : label}
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{label}</DropdownMenuLabel>
            {children}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {on && (
        <button
          type="button"
          onClick={onClear}
          aria-label={`Clear the ${label.toLowerCase()} filter`}
          className="text-link hover:bg-accent mr-1 flex size-6 items-center justify-center rounded-xs [--focus-outline-offset:-2px]"
        >
          <XIcon className="size-3.5" />
        </button>
      )}
    </span>
  );
}
