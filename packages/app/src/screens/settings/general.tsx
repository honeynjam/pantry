"use client";

import { api } from "@pantry/backend/api";
import { Button } from "@pantry/ui/components/button";
import { SegmentedControl } from "@pantry/ui/components/segmented-control";
import { useMutation } from "convex/react";
import { PlusIcon, RotateCcwIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "../../components/confirm-dialog";
import { WorkspaceMark } from "../../components/workspace-mark";
import { useCanEdit } from "../../issues/editing";
import { activeChefs, usesChefs } from "../../lib/people";
import { MODE_CHOICES, useSetMode } from "../../onboarding/mode-choice";
import { modeOf, vocabulary, type Mode } from "../../lib/vocabulary";
import { routes, useNavigation } from "../../navigation";
import { useAppCommands } from "../../shell/app-commands";
import type { WorkspaceData } from "../../shell/app-shell";
import { describeError } from "../form-error";
import { SettingsGroup, SettingsPanel } from "./parts";

/** Whether the workspace uses chefs. Off by default, and then nothing else in the app mentions them. */
function ChefsSwitch({ data }: { data: WorkspaceData }) {
  const isOwner = data.me.role === "owner";
  const canEdit = useCanEdit();
  const setChefs = useMutation(api.workspace.setChefs);
  const { navigate } = useNavigation();
  const { newChef } = useAppCommands();
  const [stopping, setStopping] = useState(false);
  const on = usesChefs(data);
  const chefs = activeChefs(data.members);

  async function change(next: boolean) {
    try {
      await setChefs({ on: next });
      toast(next ? "Chefs are on" : "Chefs are off");
    } catch (err) {
      toast.error(describeError(err, "Couldn't change that."));
    }
  }

  return (
    <SettingsGroup title="Chefs">
      <div className="border-border bg-surface flex flex-col gap-2.5 rounded-lg border p-4">
        {isOwner ? (
          <SegmentedControl
            aria-label="Use chefs"
            disabled={!canEdit}
            value={on ? "on" : "off"}
            onValueChange={(next) => {
              if ((next === "on") === on) return;
              // Nothing to lose without any chefs; with some, turning them off stops their work.
              if (next === "off" && chefs.length > 0) setStopping(true);
              else void change(next === "on");
            }}
            options={[
              { value: "off", label: "Off" },
              { value: "on", label: "On" },
            ]}
          />
        ) : (
          <span className="text-foreground text-sm">{on ? "On" : "Off"}</span>
        )}
        <p className="text-text-secondary text-sm text-pretty">
          Agents with their own name that pick up issues you mark ready, ask when something is yours
          to decide, and hand the work back for review. They run on your machine, not here. You
          don&apos;t need them to use agents: any agent can work as you.
          {!isOwner && " Only the owner can change this."}
        </p>
        {on &&
          (chefs.length === 0 ? (
            <Button
              variant="secondary"
              className="self-start"
              data-icon="inline-start"
              onClick={() => newChef()}
            >
              <PlusIcon />
              Create your first chef
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="-ml-2 self-start"
              onClick={() => navigate(routes.settings("chefs"))}
            >
              Your {chefs.length === 1 ? "chef" : `${chefs.length} chefs`}
            </Button>
          ))}
      </div>
      <ConfirmDialog
        open={stopping}
        onOpenChange={setStopping}
        title="Turn chefs off?"
        description={`${chefs.length === 1 ? `${chefs[0]!.displayName} stops` : `All ${chefs.length} chefs stop`} at once. Everything is kept: turn this on again and they carry on with the issues they have.`}
        confirmLabel="Turn off"
        onConfirm={() => change(false)}
      />
    </SettingsGroup>
  );
}

/** The icon setup took from the owner's website, shown only while there is one. */
function WorkspaceIcon({ data }: { data: WorkspaceData }) {
  const isOwner = data.me.role === "owner";
  const removeIcon = useMutation(api.workspace.removeIcon);

  async function remove() {
    try {
      await removeIcon({});
      toast("Icon removed");
    } catch (err) {
      toast.error(describeError(err, "Couldn't remove the icon."));
    }
  }

  return (
    <SettingsGroup title="Icon">
      <div className="border-border bg-surface flex items-center gap-3 rounded-lg border p-4">
        <WorkspaceMark name={data.workspace.name} iconUrl={data.workspace.iconUrl} />
        <p className="text-text-secondary min-w-0 flex-1 text-sm text-pretty">
          From your website, set up when the workspace was created. Without it the sidebar shows the
          first letter of the name.
          {!isOwner && " Only the owner can change it."}
        </p>
        {isOwner && (
          <Button variant="secondary" size="sm" onClick={() => void remove()}>
            Remove
          </Button>
        )}
      </div>
    </SettingsGroup>
  );
}

/** Workspace settings → General: what the workspace works on, whether it uses chefs, and running setup again. */
export function GeneralSettings({ data }: { data: WorkspaceData }) {
  const isOwner = data.me.role === "owner";
  const mode = modeOf(data.workspace);
  const setMode = useSetMode();
  const canEdit = useCanEdit();
  const { navigate } = useNavigation();

  async function change(next: Mode) {
    try {
      await setMode({ mode: next });
      toast(`Now set up for ${vocabulary(next).many.toLowerCase()}`);
    } catch (err) {
      toast.error(describeError(err, "Couldn't change the work type."));
    }
  }

  return (
    <SettingsPanel title="General" description={data.workspace.name}>
      {data.workspace.iconUrl && <WorkspaceIcon data={data} />}
      <SettingsGroup title="Work type">
        <div className="border-border bg-surface flex flex-col gap-2.5 rounded-lg border p-4">
          {isOwner ? (
            <SegmentedControl
              aria-label="What this workspace works on"
              disabled={!canEdit}
              value={mode}
              onValueChange={(next) => void change(next)}
              options={MODE_CHOICES.map((choice) => ({ value: choice.value, label: choice.label }))}
            />
          ) : (
            <span className="text-foreground text-sm">
              {MODE_CHOICES.find((choice) => choice.value === mode)?.label}
            </span>
          )}
          <p className="text-text-secondary text-sm text-pretty">
            Sets the words in the sidebar and what new spaces start as. Existing{" "}
            {vocabulary("both").many.toLowerCase()} keep their kind.
            {!isOwner && " Only the owner can change it."}
          </p>
        </div>
      </SettingsGroup>
      <ChefsSwitch data={data} />
      <SettingsGroup title={isOwner ? "Setup" : "Onboarding"}>
        <div className="border-border bg-surface flex items-center gap-4 rounded-lg border p-4">
          <p className="text-text-secondary flex-1 text-sm text-pretty">
            {isOwner
              ? "Walk through the setup steps again with what you have now. Nothing is recreated."
              : "See the short welcome again: theme, connecting your agent and the keys to know."}
          </p>
          <Button
            variant="secondary"
            onClick={() => navigate(routes.welcomeAgain)}
            data-icon="inline-start"
          >
            <RotateCcwIcon />
            {isOwner ? "Run setup again" : "Show onboarding"}
          </Button>
        </div>
      </SettingsGroup>
    </SettingsPanel>
  );
}
