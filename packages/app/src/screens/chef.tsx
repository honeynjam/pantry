"use client";

import { api } from "@pantry/backend/api";
import type { Doc, Id } from "@pantry/backend/dataModel";
import { isStaleRun, mergeRuleOf, type Chef } from "@pantry/backend/rules";
import { Badge } from "@pantry/ui/components/badge";
import { Button } from "@pantry/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@pantry/ui/components/dropdown-menu";
import { Input } from "@pantry/ui/components/input";
import { IssueKey } from "@pantry/ui/components/issue-key";
import { ChefAvatar } from "@pantry/ui/components/pantry-avatar";
import { PantryAvatarPicker } from "@pantry/ui/components/pantry-avatar-picker";
import { SegmentedControl } from "@pantry/ui/components/segmented-control";
import type { PantryAvatarValue } from "@pantry/ui/lib/pantry-avatars";
import { cn } from "@pantry/ui/lib/utils";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { ChefHatIcon, ChevronRightIcon, PauseIcon, PlayIcon, PlusIcon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConnectChef } from "../chefs/connect";
import { MergingControl } from "../chefs/merging-control";
import { chefStatus } from "../chefs/status";
import { useNow } from "../chefs/use-now";
import { ConfirmDialog } from "../components/confirm-dialog";
import { EmptyState } from "../components/empty-state";
import { InlineInput } from "../components/inline-input";
import { MarkdownEditor } from "../components/markdown-editor";
import { SpaceIcon } from "../components/space-icon";
import { EntryGate } from "../entry";
import { LabelsPicker, StatusPicker } from "../issues/pickers";
import { fullDate, timeAgo } from "../lib/format";
import { people, usesChefs } from "../lib/people";
import { routes, useNavigation } from "../navigation";
import { useAppCommands } from "../shell/app-commands";
import { AppShell, type WorkspaceData } from "../shell/app-shell";
import { describeError } from "./form-error";
import { NotMemberScreen } from "./not-member";
import { ChefsOff } from "./settings/chefs";
import {
  SettingsEmpty,
  SettingsGroup,
  SettingsList,
  SettingsPanel,
  SettingsRow,
} from "./settings/parts";

type ChefData = NonNullable<FunctionReturnType<typeof api.chefs.get>>;

/** A chef's page: what it's doing, its agent, where it works and what it did. */
export function ChefPage({ chefId }: { chefId: string }) {
  return (
    <EntryGate allow={["ready", "not-member"]}>
      {(state) =>
        state.kind === "not-member" ? (
          <NotMemberScreen />
        ) : (
          <AppShell
            title={(data) => (
              <ChefTitle
                name={data.members.find((member) => member._id === chefId)?.displayName ?? "Chef"}
              />
            )}
          >
            {(data) => <ChefScreen key={chefId} data={data} chefId={chefId} />}
          </AppShell>
        )
      }
    </EntryGate>
  );
}

/** "Chefs › Toast", like an issue's header: the page itself introduces the chef. */
function ChefTitle({ name }: { name: string }) {
  const { Link } = useNavigation();
  return (
    <>
      <Link
        href={routes.settings("chefs")}
        className="text-text-secondary hover:text-foreground rounded-xs text-sm transition-colors duration-(--duration-instant)"
      >
        Chefs
      </Link>
      <ChevronRightIcon className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
      <h1 className="text-foreground min-w-0 truncate text-sm tracking-normal">{name}</h1>
    </>
  );
}

function ChefScreen({ data, chefId }: { data: WorkspaceData; chefId: string }) {
  const on = usesChefs(data);
  const result = useQuery(api.chefs.get, on ? { chefId } : "skip");
  if (!on) {
    return (
      <div className="px-page flex flex-1 justify-center pt-4">
        <ChefsOff />
      </div>
    );
  }
  if (result === undefined) return null;
  if (result === null) {
    return (
      <EmptyState
        icon={<ChefHatIcon />}
        title="There's no such chef"
        description="Its link may be old. Your chefs are in Settings."
      />
    );
  }
  return (
    <div className="px-page flex flex-1 justify-center overflow-y-auto pt-4 pb-16">
      <ChefDetail data={data} result={result} />
    </div>
  );
}

function ChefDetail({ data, result }: { data: WorkspaceData; result: ChefData }) {
  const chef = result.chef as Chef;
  const { canManage, current, next, past, token } = result;
  const update = useMutation(api.chefs.update);
  const retire = useMutation(api.chefs.retire);
  const now = useNow();
  const [pendingLook, setPendingLook] = useState<PantryAvatarValue | null>(null);
  const [retiring, setRetiring] = useState(false);
  const look = pendingLook ?? chef.chef.avatar;
  const paused = chef.chef.pausedAt !== undefined;
  const retired = chef.chef.retiredAt !== undefined;
  const editable = canManage && !retired;
  const status = chefStatus(
    chef,
    { connected: token !== null, checkedInAt: token?.checkedInAt ?? null, runs: current },
    now,
  );
  const owner = data.members.find((member) => member._id === chef.chef.ownerId);
  const save = async (patch: Omit<FunctionArgs<typeof api.chefs.update>, "chefId">) => {
    try {
      await update({ chefId: chef._id, ...patch });
    } catch (err) {
      toast.error(describeError(err, "Couldn't save the chef."));
    }
  };

  return (
    <SettingsPanel
      title={chef.displayName}
      description={
        <>
          {chef.chef.job}. {status.long}
        </>
      }
      lead={
        <ChefAvatar seed={chef.displayName} look={look} mood={status.mood} className="size-16" />
      }
      actions={
        editable ? (
          <Button
            variant="outline"
            data-icon="inline-start"
            onClick={() => void save({ paused: !paused })}
          >
            {paused ? <PlayIcon /> : <PauseIcon />}
            {paused ? "Resume" : "Pause"}
          </Button>
        ) : undefined
      }
    >
      {current.length > 0 && (
        <SettingsGroup title="On its plate">
          <RunList runs={current} />
        </SettingsGroup>
      )}

      {editable && <ConnectChef chef={chef} token={token} />}

      {!retired && !paused && (
        <UpNext data={data} chef={chef} next={next} stations={result.stations} />
      )}

      {!retired && (
        <Stations data={data} chef={chef} stations={result.stations} editable={editable} />
      )}

      {!retired && (
        <SettingsGroup title="Details">
          <div className="divide-border-subtle border-border bg-surface flex flex-col divide-y rounded-lg border">
            <Row label="Name">
              {editable ? (
                <>
                  <InlineInput
                    value={chef.displayName}
                    aria-label="Name"
                    maxLength={40}
                    className="-ml-3 h-7 flex-1"
                    onSave={(name) => save({ name })}
                  />
                  <PantryAvatarPicker
                    chef
                    value={look}
                    seed={chef.displayName}
                    label="Mascot"
                    onChange={async (avatar) => {
                      setPendingLook(avatar);
                      await save({ avatar });
                      setPendingLook((shown) => (shown === avatar ? null : shown));
                    }}
                  />
                </>
              ) : (
                chef.displayName
              )}
            </Row>
            <Row label="Job">
              {editable ? (
                <InlineInput
                  value={chef.chef.job}
                  aria-label="Job"
                  maxLength={40}
                  className="-ml-3 h-7 flex-1"
                  onSave={(job) => save({ job })}
                />
              ) : (
                chef.chef.job
              )}
            </Row>
            <Row label="At once" hint="Issues waiting for an answer or a review don't count.">
              <SegmentedControl
                size="sm"
                aria-label="How many issues it works on at once"
                value={String(chef.chef.limit)}
                onValueChange={(limit) => editable && void save({ limit: Number(limit) })}
                options={[...new Set([1, 2, 3, 5, chef.chef.limit])]
                  .sort((a, b) => a - b)
                  .map((limit) => ({ value: String(limit), label: String(limit) }))}
              />
            </Row>
            <Row label="Belongs to" hint="Its questions and finished work go to them.">
              {editable && people(data.members).length > 1 ? (
                <SegmentedControl
                  size="sm"
                  aria-label="Belongs to"
                  value={chef.chef.ownerId as string}
                  onValueChange={(ownerId) => void save({ ownerId: ownerId as Id<"members"> })}
                  options={people(data.members).map((member) => ({
                    value: member._id as string,
                    label: member.displayName,
                  }))}
                />
              ) : (
                (owner?.displayName ?? "Someone")
              )}
            </Row>
          </div>
        </SettingsGroup>
      )}

      {past.length > 0 && (
        <SettingsGroup title="Lately">
          <RunList runs={past} />
        </SettingsGroup>
      )}

      {editable && (
        <SettingsGroup title="Retire">
          <div className="border-border bg-surface flex items-center gap-4 rounded-lg border p-4">
            <p className="text-text-secondary flex-1 text-sm text-pretty">
              It stops for good and leaves every list. Its name stays on what it did.
            </p>
            <Button variant="secondary" onClick={() => setRetiring(true)}>
              Retire {chef.displayName}
            </Button>
          </div>
        </SettingsGroup>
      )}
      <ConfirmDialog
        open={retiring}
        onOpenChange={setRetiring}
        title={`Retire ${chef.displayName}?`}
        description={
          current.length > 0
            ? `What it's working on goes back in line for other chefs, and its other open issues go to ${owner?.displayName ?? "its owner"}. This can't be undone.`
            : `Its open issues go to ${owner?.displayName ?? "its owner"}. This can't be undone, but you can always create another chef.`
        }
        confirmLabel="Retire"
        destructive
        onConfirm={async () => {
          try {
            await retire({ chefId: chef._id });
            toast(`${chef.displayName} is retired`);
          } catch (err) {
            toast.error(describeError(err, "Couldn't retire the chef."));
          }
        }}
      />
    </SettingsPanel>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-row flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 pr-3 pl-4 text-sm">
      <span className="text-text-secondary w-24 shrink-0">{label}</span>
      {children}
      {hint && <span className="text-muted-foreground text-xs text-pretty">{hint}</span>}
    </div>
  );
}

const RUN_WORDS: Record<
  Doc<"runs">["state"],
  { label: string; tone: "default" | "warning" | "destructive" | "outline" | "success" }
> = {
  running: { label: "Working", tone: "default" },
  waiting: { label: "Needs an answer", tone: "warning" },
  answered: { label: "Answered", tone: "default" },
  givenBack: { label: "Gave it back", tone: "destructive" },
  finished: { label: "Handed over", tone: "success" },
  released: { label: "Stopped", tone: "outline" },
};

function RunList({ runs }: { runs: ChefData["current"] }) {
  const { Link } = useNavigation();
  const now = useNow();
  return (
    <SettingsList>
      {runs.map((run) => {
        const words = isStaleRun(run, now)
          ? { label: "Gone quiet", tone: "warning" as const }
          : run.kind === "review" && run.state === "running"
            ? { label: "Reviewing", tone: "default" as const }
            : run.merged
              ? { label: "Merged", tone: "success" as const }
              : run.merging && run.state === "running"
                ? { label: "Merging", tone: "default" as const }
                : run.verdict
                  ? run.verdict === "approved"
                    ? { label: "Approved", tone: "success" as const }
                    : { label: "Asked for changes", tone: "warning" as const }
                  : RUN_WORDS[run.state];
        const at = run.endedAt ?? run.updatedAt;
        return (
          <li key={run._id}>
            <Link
              href={routes.issue(run.issue.key)}
              className="hover:bg-accent flex min-h-12 items-center gap-3 px-4 py-1.5 text-sm transition-colors duration-(--duration-instant)"
            >
              <IssueKey value={run.issue.key} className="shrink-0" />
              <span className="text-foreground min-w-0 flex-1 truncate">{run.issue.title}</span>
              <Badge variant={words.tone}>{words.label}</Badge>
              <span className="text-muted-foreground w-20 text-right text-xs" title={fullDate(at)}>
                {timeAgo(at, now)}
              </span>
            </Link>
          </li>
        );
      })}
    </SettingsList>
  );
}

const WHY: Record<ChefData["next"]["issues"][number]["why"], ReactNode> = {
  merge: <Badge variant="success">Approved, to merge</Badge>,
  sentBack: <Badge variant="warning">Sent back</Badge>,
  ready: null,
};

/** What the chef takes at its next check-ins, or how to give it something: the answer to "did that work?". */
function UpNext({
  data,
  chef,
  next,
  stations,
}: {
  data: WorkspaceData;
  chef: Chef;
  next: ChefData["next"];
  stations: Doc<"chefStations">[];
}) {
  const { Link } = useNavigation();
  const { newIssue } = useAppCommands();
  const works = chef.chef.does === "work";
  const space = data.spaces.find((row) => stations.some((station) => station.spaceId === row._id));
  const labels = data.labels.filter((label) => stations[0]?.allLabelIds.includes(label._id));
  return (
    <SettingsGroup
      title="Up next"
      actions={
        works && space ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => newIssue({ space, assigneeId: chef._id })}
          >
            <PlusIcon />
            New issue for {chef.displayName}
          </Button>
        ) : undefined
      }
    >
      {next.issues.length === 0 ? (
        <SettingsEmpty>
          {!space
            ? "Nothing: it doesn't work anywhere yet. Add a space below."
            : works
              ? `Nothing. Assign ${chef.displayName} an issue${labels.length > 0 ? `, or add the label ${labels.map((label) => `“${label.name}”`).join(" and ")} to one` : ""}.`
              : "Nothing. Issues show up here when they reach In Review."}
        </SettingsEmpty>
      ) : (
        <SettingsList>
          {next.issues.map((issue) => (
            <li key={issue._id}>
              <Link
                href={routes.issue(issue.key)}
                className="hover:bg-accent min-h-row flex items-center gap-3 px-4 py-1.5 text-sm transition-colors duration-(--duration-instant)"
              >
                <IssueKey value={issue.key} className="shrink-0" />
                <span className="text-foreground min-w-0 flex-1 truncate">{issue.title}</span>
                {WHY[issue.why]}
              </Link>
            </li>
          ))}
          {next.more > 0 && (
            <SettingsRow className="text-muted-foreground min-h-9 text-xs">
              And {next.more} more
            </SettingsRow>
          )}
        </SettingsList>
      )}
    </SettingsGroup>
  );
}

function Stations({
  data,
  chef,
  stations,
  editable,
}: {
  data: WorkspaceData;
  chef: Chef;
  stations: Doc<"chefStations">[];
  editable: boolean;
}) {
  const setStation = useMutation(api.chefs.setStation);
  const removeStation = useMutation(api.chefs.removeStation);
  const act = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (err) {
      toast.error(describeError(err, "Couldn't save where it works."));
    }
  };
  const shown = stations.flatMap((station) => {
    const space = data.spaces.find((row) => row._id === station.spaceId);
    return space ? [{ station, space }] : [];
  });
  const free = data.spaces.filter((space) => !stations.some((row) => row.spaceId === space._id));
  const pickable = data.statuses.filter(
    (status) => status.category === "backlog" || status.category === "unstarted",
  );

  return (
    <SettingsGroup
      title="Works in"
      actions={
        editable && free.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" variant="ghost" />}>
              <PlusIcon />
              Add a space
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              {free.map((space) => (
                <DropdownMenuItem
                  key={space._id}
                  onClick={() =>
                    void act(() =>
                      setStation({
                        chefId: chef._id,
                        spaceId: space._id,
                        // Same labels as where it already works, so a new space isn't suddenly wide open.
                        allLabelIds: stations[0]?.allLabelIds ?? [],
                        alwaysAsk: stations[0]?.alwaysAsk ?? "",
                      }),
                    )
                  }
                >
                  <SpaceIcon space={space} size="xs" />
                  {space.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : undefined
      }
    >
      {shown.length === 0 ? (
        <SettingsEmpty>Nowhere yet, so it has nothing to pick up.</SettingsEmpty>
      ) : (
        <div className="flex flex-col gap-3">
          {shown.map(({ station, space }) => {
            const save = (patch: Partial<FunctionArgs<typeof api.chefs.setStation>>) =>
              void act(() => setStation({ chefId: chef._id, spaceId: space._id, ...patch }));
            return (
              <div
                key={station._id}
                className="divide-border-subtle border-border bg-surface flex flex-col divide-y rounded-lg border"
              >
                <div className="min-h-row flex items-center gap-2.5 py-1.5 pr-2 pl-4 text-sm">
                  <SpaceIcon space={space} size="sm" />
                  <span className="text-foreground min-w-0 flex-1 truncate font-medium">
                    {space.name}
                  </span>
                  {editable && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Stop working in ${space.name}`}
                      onClick={() =>
                        void act(() => removeStation({ chefId: chef._id, spaceId: space._id }))
                      }
                    >
                      <XIcon />
                    </Button>
                  )}
                </div>
                <fieldset disabled={!editable} className="contents">
                  <PicksUp
                    data={data}
                    chef={chef}
                    station={station}
                    statuses={pickable}
                    editable={editable}
                    save={save}
                  />
                  {chef.chef.does === "work" && (
                    <div className="flex gap-3 py-2.5 pr-3 pl-4 text-sm max-sm:flex-col max-sm:gap-1.5">
                      <span className="text-text-secondary w-24 shrink-0 sm:pt-1">When done</span>
                      <MergingControl
                        value={mergeRuleOf(station)}
                        disabled={!editable}
                        onChange={(merging) => save({ merging })}
                      />
                    </div>
                  )}
                  <Row label="Always ask">
                    <AlwaysAsk
                      value={station.alwaysAsk}
                      onSave={(alwaysAsk) => save({ alwaysAsk })}
                    />
                  </Row>
                  <div className="flex flex-col gap-1 px-4 py-2.5">
                    <span className="text-text-secondary text-sm">Brief</span>
                    <MarkdownEditor
                      value={station.brief}
                      editable={editable}
                      aria-label={`Brief for ${space.name}`}
                      placeholder={`How ${chef.displayName} should work here. It reads this with the space's context doc.`}
                      className="hover:bg-accent -mx-2 rounded-md transition-colors duration-(--duration-instant) focus-within:bg-transparent"
                      contentClassName="min-h-14 px-2 py-1.5"
                      onSave={(brief) => save({ brief })}
                    />
                  </div>
                </fieldset>
              </div>
            );
          })}
        </div>
      )}
    </SettingsGroup>
  );
}

/**
 * What it takes by itself, read as a sentence: "Todo with the label Ready for chefs". The second set of labels
 * is for few people, so it only shows once it's used or asked for.
 */
function PicksUp({
  data,
  chef,
  station,
  statuses,
  editable,
  save,
}: {
  data: WorkspaceData;
  chef: Chef;
  station: Doc<"chefStations">;
  statuses: Doc<"statuses">[];
  editable: boolean;
  save: (patch: Partial<FunctionArgs<typeof api.chefs.setStation>>) => void;
}) {
  const [more, setMore] = useState(false);
  const works = chef.chef.does === "work";
  const { allLabelIds, anyLabelIds } = station;
  const showAny = more || anyLabelIds.length > 0;
  return (
    <>
      <Row label={works ? "Picks up" : "Reviews"}>
        {works ? (
          <StatusPicker
            statuses={statuses}
            value={station.statusId}
            onChange={(statusId) => save({ statusId })}
            variant="chip"
          />
        ) : (
          <span className="text-foreground">In Review</span>
        )}
        <span className="text-text-secondary">
          {allLabelIds.length > 1 ? "with all labels of" : "with the label"}
        </span>
        <LabelsPicker
          labels={data.labels}
          value={allLabelIds}
          onChange={(next) => save({ allLabelIds: next })}
          variant="chip"
        />
        {editable && !showAny && allLabelIds.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => setMore(true)}>
            <PlusIcon />
            And one of…
          </Button>
        )}
        <span
          className={cn(
            "basis-full text-xs text-pretty sm:pl-27",
            works && allLabelIds.length + anyLabelIds.length === 0
              ? "text-warning-foreground"
              : "text-muted-foreground",
          )}
        >
          {works
            ? allLabelIds.length + anyLabelIds.length === 0
              ? "Without a label it takes everything in that status."
              : `And every issue you assign to ${chef.displayName}, whatever its status or labels.`
            : allLabelIds.length + anyLabelIds.length === 0
              ? "Without a label it reviews everything there, people's work too."
              : "Everything else in review comes straight to you."}
        </span>
      </Row>
      {showAny && (
        <Row label="And one of" hint="It also needs at least one of these.">
          <LabelsPicker
            labels={data.labels}
            value={anyLabelIds}
            onChange={(next) => save({ anyLabelIds: next })}
            variant="chip"
          />
        </Row>
      )}
    </>
  );
}

/** Unlike a name, this may be emptied: saves on Enter or blur, Esc puts it back. */
function AlwaysAsk({ value, onSave }: { value: string; onSave: (next: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      value={draft ?? value}
      maxLength={500}
      aria-label="What it always asks about"
      placeholder="e.g. Pricing, copy, what's free or paid"
      className="hover:border-input -ml-3 h-7 flex-1 border-transparent bg-transparent shadow-none dark:bg-transparent"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft !== null && draft.trim() !== value) onSave(draft.trim());
        setDraft(null);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setDraft(null);
      }}
    />
  );
}
