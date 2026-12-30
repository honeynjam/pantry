"use client";

import { api } from "@pantry/backend/api";
import type { Doc, Id } from "@pantry/backend/dataModel";
import { isPerson } from "@pantry/backend/rules";
import { PersonAvatar } from "@pantry/ui/components/avatar-stack";
import { Badge } from "@pantry/ui/components/badge";
import { Button } from "@pantry/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@pantry/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@pantry/ui/components/dropdown-menu";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@pantry/ui/components/field";
import { Input } from "@pantry/ui/components/input";
import { SegmentedControl } from "@pantry/ui/components/segmented-control";
import { Textarea } from "@pantry/ui/components/textarea";
import { focusRing } from "@pantry/ui/lib/styles";
import { cn } from "@pantry/ui/lib/utils";
import { useMutation } from "convex/react";
import { CheckIcon, MoreHorizontalIcon, PlusIcon, XIcon } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { MarkdownEditor } from "../components/markdown-editor";
import { answers, useDecisionActions } from "../issues/actions";
import { EditControls } from "../issues/editing";
import { fullDate, timeAgo } from "../lib/format";
import { people, personOf } from "../lib/people";
import { unsentValue } from "../lib/unsent";
import { describeError, FormError } from "../screens/form-error";
import { useShortcutScope } from "../use-shortcuts";

type Decision = Pick<
  Doc<"decisions">,
  "_id" | "_creationTime" | "question" | "options" | "recommended" | "askedById" | "forId" | "via"
>;

/**
 * An open question: pick an option, write an answer, or both. Used on the issue and in Needs you.
 * `children` sits above the question (the issue it's about, in Needs you).
 */
export function DecisionCard({
  decision,
  members,
  me,
  children,
}: {
  decision: Decision;
  members: Doc<"members">[];
  me: Doc<"members">;
  children?: ReactNode;
}) {
  const { answer, withdraw } = useDecisionActions();
  // One that didn't arrive: answering took the card off the page, so it's back with what was in it.
  const [unsent] = useState(() => unsentValue(answers, me._id, decision._id));
  const [picked, setPicked] = useState(unsent?.picked ?? null);
  const [text, setText] = useState(unsent?.text ?? "");
  const [pending, setPending] = useState(false);
  const askedBy = members.find((member) => member._id === decision.askedById);
  const isFor = members.find((member) => member._id === decision.forId);
  const legend = useId();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    if (await answer(me._id, decision._id, { picked, text }))
      toast(askedBy?.chef ? `Answered. ${askedBy.displayName} will carry on.` : "Answered");
    else setPending(false);
  }

  return (
    <form
      onSubmit={submit}
      aria-label="Question waiting for an answer"
      className="border-border bg-surface flex flex-col gap-3 rounded-lg border p-4"
    >
      <EditControls>
        {children}
        <div className="text-muted-foreground flex items-center gap-2 text-xs">
          <PersonAvatar person={personOf(askedBy)} size="sm" mood="asking" />
          <span className="min-w-0">
            <span className="text-foreground font-medium">{askedBy?.displayName ?? "Someone"}</span>{" "}
            asks{decision.forId === me._id ? " you" : ` ${isFor?.displayName ?? "someone"}`}
          </span>
          <time
            dateTime={new Date(decision._creationTime).toISOString()}
            title={fullDate(decision._creationTime)}
          >
            {timeAgo(decision._creationTime)}
          </time>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="ml-auto"
                  aria-label="Question actions"
                />
              }
            >
              <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              <DropdownMenuItem onClick={() => void withdraw(decision._id)}>
                <XIcon />
                Drop the question
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <MarkdownEditor value={decision.question} editable={false} contentClassName="text-sm" />
        {decision.options.length > 0 && (
          <div role="radiogroup" aria-label="Answers" className="flex flex-col gap-1.5">
            {decision.options.map((option, index) => (
              <button
                key={index}
                type="button"
                role="radio"
                aria-checked={picked === index}
                // Picking the same one again clears it, so a written answer can stand alone.
                onClick={() => setPicked(picked === index ? null : index)}
                className={cn(
                  "border-border hover:bg-accent aria-checked:border-brand aria-checked:bg-selected min-h-control flex items-center gap-2.5 rounded-md border px-3 py-2 text-left text-sm transition-colors duration-(--duration-instant)",
                  focusRing,
                )}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-foreground">{option.label}</span>
                  {option.detail && (
                    <span className="text-text-secondary text-xs text-pretty">{option.detail}</span>
                  )}
                </span>
                {decision.recommended === index && <Badge variant="outline">Suggested</Badge>}
                <CheckIcon
                  className={cn("text-link size-4 shrink-0", picked !== index && "invisible")}
                  aria-hidden
                />
              </button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2 max-sm:flex-col max-sm:items-stretch">
          <label htmlFor={legend} className="sr-only">
            Your answer
          </label>
          <Textarea
            id={legend}
            value={text}
            rows={1}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void submit(event);
            }}
            placeholder={
              decision.options.length > 0
                ? "Add a note, or answer in your own words"
                : "Your answer"
            }
            className="min-h-control flex-1 resize-none py-1.5"
          />
          <Button
            type="submit"
            variant="secondary"
            disabled={pending || (picked === null && !text.trim())}
          >
            {pending ? "Saving…" : "Answer"}
          </Button>
        </div>
      </EditControls>
    </form>
  );
}

/** Ask someone in the workspace to decide something about an issue. */
export function AskDecisionDialog({
  open,
  onOpenChange,
  issue,
  members,
  me,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issue: Pick<Doc<"issues">, "_id" | "key">;
  members: Doc<"members">[];
  me: Doc<"members">;
}) {
  useShortcutScope("overlay", open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open && (
          <AskForm issue={issue} members={members} me={me} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AskForm({
  issue,
  members,
  me,
  onDone,
}: {
  issue: Pick<Doc<"issues">, "_id" | "key">;
  members: Doc<"members">[];
  me: Doc<"members">;
  onDone: () => void;
}) {
  const ask = useMutation(api.decisions.ask);
  const everyone = people(members).filter(isPerson);
  const others = everyone.filter((member) => member._id !== me._id);
  const [forId, setForId] = useState<Id<"members">>((others[0] ?? me)._id);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      await ask({
        issueId: issue._id,
        question,
        forId,
        options: options.filter((option) => option.trim()).map((label) => ({ label })),
      });
      onDone();
    } catch (err) {
      setError(describeError(err, "Couldn't ask."));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Ask for a decision</DialogTitle>
        <DialogDescription>{issue.key} shows as waiting until someone answers.</DialogDescription>
      </DialogHeader>
      <FieldGroup className="gap-3">
        <Field>
          <FieldLabel htmlFor="ask-question">Question</FieldLabel>
          <Textarea
            id="ask-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="e.g. Is this free, or part of Pro?"
            autoFocus
            required
          />
        </Field>
        {everyone.length > 1 && (
          <Field>
            <FieldLabel>For</FieldLabel>
            <SegmentedControl
              aria-label="Who decides"
              value={forId}
              onValueChange={(next) => setForId(next as Id<"members">)}
              options={everyone.map((member) => ({
                value: member._id as string,
                label: member._id === me._id ? "Me" : member.displayName,
              }))}
            />
          </Field>
        )}
        <Field>
          <FieldLabel>Answers to pick from</FieldLabel>
          {options.map((option, index) => (
            <div key={index} className="flex items-center gap-1.5">
              <Input
                value={option}
                maxLength={120}
                aria-label={`Answer ${index + 1}`}
                autoFocus={option === ""}
                onChange={(event) =>
                  setOptions(options.map((row, i) => (i === index ? event.target.value : row)))
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove answer ${index + 1}`}
                onClick={() => setOptions(options.filter((_, i) => i !== index))}
              >
                <XIcon />
              </Button>
            </div>
          ))}
          {options.length < 6 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-ml-1 w-fit! self-start"
              onClick={() => setOptions([...options, ""])}
            >
              <PlusIcon />
              Add an answer
            </Button>
          )}
          <FieldDescription>Optional. They can always write their own.</FieldDescription>
        </Field>
      </FieldGroup>
      <FormError message={error} />
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending || !question.trim()}>
          {pending ? "Asking…" : "Ask"}
        </Button>
      </DialogFooter>
    </form>
  );
}
