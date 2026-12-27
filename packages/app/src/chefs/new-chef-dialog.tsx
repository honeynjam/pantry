"use client";

import { api } from "@pantry/backend/api";
import type { Doc, Id } from "@pantry/backend/dataModel";
import type { MergeRule } from "@pantry/backend/rules";
import { Button } from "@pantry/ui/components/button";
import { Checkbox } from "@pantry/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@pantry/ui/components/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@pantry/ui/components/field";
import { Input } from "@pantry/ui/components/input";
import { PantryAvatarPicker } from "@pantry/ui/components/pantry-avatar-picker";
import { randomPantryAvatar, type PantryAvatarValue } from "@pantry/ui/lib/pantry-avatars";
import { focusRing } from "@pantry/ui/lib/styles";
import { cn } from "@pantry/ui/lib/utils";
import { useAction, useMutation } from "convex/react";
import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { SpaceIcon, spaceLook } from "../components/space-icon";
import { activeChefs } from "../lib/people";
import { modeOf, vocabulary } from "../lib/vocabulary";
import { routes, useNavigation } from "../navigation";
import { describeError, FormError } from "../screens/form-error";
import type { WorkspaceData } from "../shell/app-shell";
import { useShortcutScope } from "../use-shortcuts";
import { MergingControl } from "./merging-control";
import { keepFreshToken } from "./fresh-tokens";
import { JOBS, readyLabel, SHAPE_NAME, type Job } from "./setup";

/**
 * A chef in one step: its face and name, its job, and where it works. Its page opens next, with the command
 * that starts it ready to copy. Everything else (brief, limits) is there too, for later.
 */
export function NewChefDialog({
  open,
  onOpenChange,
  data,
  space,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: WorkspaceData;
  space?: Doc<"spaces">;
}) {
  useShortcutScope("overlay", open);
  const name = useRef<HTMLInputElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent initialFocus={name} className="top-[min(8dvh,5rem)] sm:max-w-lg">
        {open && (
          <NewChefForm
            nameRef={name}
            data={data}
            space={space}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The first chef starts from a mascot a space used to have; later ones are a surprise. */
function firstLook(data: WorkspaceData): PantryAvatarValue {
  const taken = new Set(activeChefs(data.members).map((chef) => chef.chef.avatar.shape));
  const chosen = data.spaces.find((row) => row.avatar);
  if (taken.size === 0 && chosen) return spaceLook(chosen);
  for (let tries = 0; tries < 20; tries++) {
    const look = randomPantryAvatar();
    if (!taken.has(look.shape)) return look;
  }
  return randomPantryAvatar();
}

function NewChefForm({
  nameRef,
  data,
  space,
  onDone,
}: {
  nameRef: RefObject<HTMLInputElement | null>;
  data: WorkspaceData;
  space?: Doc<"spaces">;
  onDone: () => void;
}) {
  const create = useMutation(api.chefs.create);
  const createToken = useAction(api.chefs.createToken);
  const createLabel = useMutation(api.labels.create);
  const { navigate } = useNavigation();
  const words = vocabulary(modeOf(data.workspace));
  const [look, setLook] = useState(() => firstLook(data));
  const [name, setName] = useState<string | null>(null);
  const hasDev = activeChefs(data.members).some((chef) => chef.chef.does === "work");
  const [job, setJob] = useState<Job>(hasDev ? JOBS[1]! : JOBS[0]!);
  const [title, setTitle] = useState("");
  const [spaceIds, setSpaceIds] = useState<Id<"spaces">[]>(() =>
    space ? [space._id] : data.spaces.length === 1 ? [data.spaces[0]!._id] : [],
  );
  const [merging, setMerging] = useState<MergeRule>("person");
  const whenDone = useRef<HTMLDivElement>(null);
  // Choosing to merge adds a choice and a warning: on a short window they'd be out of sight.
  useEffect(() => {
    if (merging !== "person") whenDone.current?.scrollIntoView({ block: "nearest" });
  }, [merging]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const shownName = name ?? SHAPE_NAME[look.shape];
  const label = readyLabel(job, job.id === "custom" ? title : job.title);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      let labelIds: Id<"labels">[] = [];
      if (job.does === "work") {
        const ready = data.labels.find((row) => row.name.toLowerCase() === label.toLowerCase());
        labelIds = [ready?._id ?? (await createLabel({ name: label, color: "green" }))];
      }
      const created = await create({
        name: shownName,
        job: job.id === "custom" ? title : job.title,
        does: job.does,
        avatar: look,
        spaceIds,
        labelIds,
        alwaysAsk: job.alwaysAsk,
        ...(job.merges ? { merging } : {}),
      });
      // Its command needs a token. If this fails the chef is there all the same, and its page offers one.
      try {
        keepFreshToken(created.chefId, {
          token: (await createToken({ chefId: created.chefId })).token,
          renewed: false,
        });
      } catch {
        // Handled on its page.
      }
      onDone();
      navigate(routes.chef(created.chefId));
    } catch (err) {
      setError(describeError(err, "Couldn't create the chef."));
      setPending(false);
    }
  }

  return (
    // Never taller than the window: the fields scroll, the buttons stay.
    <form
      onSubmit={submit}
      className="flex max-h-[calc(100dvh-min(8dvh,5rem)-4rem)] flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>New chef</DialogTitle>
        <DialogDescription>
          An agent with its own name and job. Next, you start it with one command.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup className="-mx-6 -my-1 min-h-0 w-auto gap-4 overflow-y-auto px-6 py-1">
        <div className="flex items-end gap-3">
          <PantryAvatarPicker
            value={look}
            onChange={setLook}
            seed="new-chef"
            label="Mascot"
            size="xl"
            chef
            className="-ml-1"
          />
          <Field className="flex-1">
            <FieldLabel htmlFor="chef-name">Name</FieldLabel>
            <Input
              ref={nameRef}
              id="chef-name"
              value={shownName}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => setName(event.target.value)}
              maxLength={40}
              required
              autoComplete="off"
            />
          </Field>
        </div>
        <Field>
          <FieldLabel>Job</FieldLabel>
          <div role="radiogroup" aria-label="Job" className="grid gap-1.5 sm:grid-cols-2">
            {JOBS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={option.id === job.id}
                onClick={() => setJob(option)}
                className={cn(
                  "border-border hover:bg-accent aria-checked:border-brand aria-checked:bg-selected flex flex-col gap-0.5 rounded-md border px-3 py-2.5 text-left transition-colors duration-(--duration-instant)",
                  focusRing,
                )}
              >
                <span className="text-foreground text-sm font-medium">{option.title}</span>
                <span className="text-text-secondary text-xs text-pretty">
                  {option.description}
                </span>
              </button>
            ))}
          </div>
          {job.id === "custom" && (
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              aria-label="What's its job called?"
              placeholder="What's its job called? e.g. Support"
              maxLength={40}
              required
            />
          )}
        </Field>
        <Field>
          <FieldLabel>Works in</FieldLabel>
          {data.spaces.length === 0 ? (
            <FieldDescription>
              Add a {words.one} first, then tell the chef about it.
            </FieldDescription>
          ) : (
            <div className="border-border divide-border-subtle max-h-44 divide-y overflow-y-auto rounded-md border">
              {data.spaces.map((row) => (
                <label
                  key={row._id}
                  className="hover:bg-accent flex h-9 items-center gap-2.5 px-3 text-sm"
                >
                  <Checkbox
                    checked={spaceIds.includes(row._id)}
                    onCheckedChange={(checked) =>
                      setSpaceIds(
                        checked ? [...spaceIds, row._id] : spaceIds.filter((id) => id !== row._id),
                      )
                    }
                  />
                  <SpaceIcon space={row} size="sm" />
                  <span className="text-foreground min-w-0 flex-1 truncate">{row.name}</span>
                </label>
              ))}
            </div>
          )}
          <FieldDescription>
            {spaceIds.length === 0 && data.spaces.length > 0
              ? "Pick at least one."
              : job.does === "review"
                ? "It reviews every issue that reaches In Review there, before you see it."
                : `It takes the issues you assign to it, and Todo issues with the label “${label}”.`}
          </FieldDescription>
        </Field>
        {job.merges && (
          <Field ref={whenDone}>
            <FieldLabel>When it&apos;s done</FieldLabel>
            <MergingControl value={merging} onChange={setMerging} />
          </Field>
        )}
      </FieldGroup>
      <FormError message={error} />
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={
            pending ||
            !shownName.trim() ||
            spaceIds.length === 0 ||
            (job.id === "custom" && !title.trim())
          }
        >
          {pending ? "Creating…" : "Create chef"}
        </Button>
      </DialogFooter>
    </form>
  );
}
