"use client";

import { api } from "@pantry/backend/api";
import { Button } from "@pantry/ui/components/button";
import { ChefAvatar } from "@pantry/ui/components/pantry-avatar";
import { useQuery } from "convex/react";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { chefStatus } from "../../chefs/status";
import { useNow } from "../../chefs/use-now";
import { activeChefs, isChef, usesChefs } from "../../lib/people";
import { routes, useNavigation } from "../../navigation";
import { useAppCommands } from "../../shell/app-commands";
import type { WorkspaceData } from "../../shell/app-shell";
import { SettingsGroup, SettingsList, SettingsPanel } from "./parts";

const LINE_UP = [
  { shape: "toast", color: "blue", mood: "working" },
  { shape: "egg", color: "violet", mood: undefined },
  { shape: "honey", color: "orange", mood: "done" },
] as const;

/** Settings → Chefs: who works here, and what a chef is for whoever has none yet. */
export function ChefsSettings({ data }: { data: WorkspaceData }) {
  const { newChef } = useAppCommands();
  const chefs = activeChefs(data.members);
  if (!usesChefs(data)) return <ChefsOff />;
  const retired = data.members.filter(isChef).filter((chef) => chef.chef.retiredAt !== undefined);
  return (
    <SettingsPanel
      title="Chefs"
      description="Agents with their own name, job and limits. They pick up issues you mark ready, ask when something is yours to decide, and hand the work back for review."
      actions={
        chefs.length > 0 ? (
          <Button variant="outline" onClick={() => newChef()} data-icon="inline-start">
            <PlusIcon />
            New chef
          </Button>
        ) : undefined
      }
    >
      {chefs.length === 0 ? (
        <div className="border-border bg-surface flex flex-col items-start gap-5 rounded-lg border p-6">
          <div className="flex items-end gap-2" aria-hidden>
            {LINE_UP.map((look) => (
              <ChefAvatar
                key={look.shape}
                seed={look.shape}
                look={look}
                mood={look.mood}
                className="size-14"
              />
            ))}
          </div>
          <div className="text-text-secondary flex max-w-prose flex-col gap-2 text-sm text-pretty">
            <p>
              Create one, paste one command in a terminal, and assign it an issue. It works on your
              own computer with Claude Code, Codex or Cursor. This app keeps the board, the limits
              and the questions, and never runs a model or touches your code.
            </p>
            <p>
              Chefs can&apos;t delete issues or change settings, and they only merge where you let
              them.
            </p>
          </div>
          <Button variant="secondary" onClick={() => newChef()} data-icon="inline-start">
            <PlusIcon />
            Create your first chef
          </Button>
        </div>
      ) : (
        <ChefList data={data} />
      )}
      {retired.length > 0 && (
        <SettingsGroup title="Retired">
          <SettingsList>
            {retired.map((chef) => (
              <ChefRow key={chef._id} chef={chef} status="Retired" />
            ))}
          </SettingsList>
        </SettingsGroup>
      )}
    </SettingsPanel>
  );
}

/** Where an old link to a chef or to these settings lands while chefs are off. */
export function ChefsOff() {
  const { Link } = useNavigation();
  return (
    <SettingsPanel title="Chefs" description="Chefs are turned off in this workspace.">
      <p className="text-text-secondary text-sm text-pretty">
        The owner can turn them on in{" "}
        <Link href={routes.settings("general")} className="text-link hover:underline">
          Settings → General
        </Link>
        . Chefs you had are kept.
      </p>
    </SettingsPanel>
  );
}

function ChefList({ data }: { data: WorkspaceData }) {
  const activity = useQuery(api.chefs.list);
  const now = useNow();
  const chefs = activeChefs(data.members);
  return (
    <SettingsGroup title="Active" hint={<span className="tabular">{chefs.length}</span>}>
      <SettingsList>
        {chefs.map((chef) => {
          const status = chefStatus(
            chef,
            activity?.find((row) => row.chefId === chef._id),
            now,
          );
          return (
            <ChefRow
              key={chef._id}
              chef={chef}
              mood={activity ? status.mood : undefined}
              status={activity ? status.short : ""}
            />
          );
        })}
      </SettingsList>
    </SettingsGroup>
  );
}

function ChefRow({
  chef,
  mood,
  status,
}: {
  chef: ReturnType<typeof activeChefs>[number];
  mood?: ReturnType<typeof chefStatus>["mood"];
  status: string;
}) {
  const { Link } = useNavigation();
  return (
    <li>
      <Link
        href={routes.chef(chef._id)}
        className="group hover:bg-accent flex min-h-12 items-center gap-3 px-4 py-1.5 text-sm transition-colors duration-(--duration-instant)"
      >
        <ChefAvatar seed={chef.displayName} look={chef.chef.avatar} mood={mood} size="lg" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-foreground truncate">{chef.displayName}</span>
          <span className="text-text-secondary truncate text-xs">{chef.chef.job}</span>
        </span>
        <span className="text-muted-foreground tabular text-xs">{status}</span>
        <ChevronRightIcon
          className="text-faint-foreground group-hover:text-muted-foreground size-3.5"
          aria-hidden
        />
      </Link>
    </li>
  );
}
