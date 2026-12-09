"use client";

import { useId, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import {
  FIND_TIME_CLOSE_CHOICES,
  FIND_TIME_DURATION_CHOICES,
  FIND_TIME_NOTE_MAX_LENGTH,
  FIND_TIME_OPTIONS_MAX,
  FIND_TIME_OPTIONS_MIN,
  FIND_TIME_TITLE_MAX_LENGTH,
  buildFindTimeMessage,
  findTimeClosesAt,
  findTimeDraftErrors,
  type FindTimeCloseChoice,
  type FindTimePayload,
} from "@repo/chat-core/find-times";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TimeField } from "@/components/ui/time-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FieldError,
  FormFooter,
  fieldClass,
  primarySize,
  useReportDraft,
} from "@/components/shared/short-form";
import {
  addFindTimeRow,
  findTimeRowInstant,
  type FindTimeDraftRow,
  type FindTimeFormDraft,
} from "@repo/chat-core/find-time-draft";
import { cn } from "@/lib/utils";

type Problems = ReturnType<typeof findTimeDraftErrors>;

export interface FindTimeFormProps {
  /** What the form opens on: blank (`emptyFindTimeDraft`) or kept. */
  initialDraft: FindTimeFormDraft;
  onDraftChange?: (draft: FindTimeFormDraft) => void;
  /** Queues the card in the channel the form was opened in. Never rejects. */
  onPost: (card: {
    content: string;
    payload: FindTimePayload;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  onDone: () => void;
  onDiscard: () => void;
  /** Injected so the times and the close time are deterministic under test. */
  now?: () => Date;
}

/**
 * The + card's Find a time form (#6335), the web twin of the phone's New Find
 * a time sheet: a title, three to eight proposed times (each a date and a
 * start, in the organizer's zone; the first tomorrow at 7 PM and each added
 * one the evening after the last, as Doodle's and Calendly's meeting polls
 * offer slots), how long the event runs, when answers close (three days by
 * default) and optional details. `findTimeDraftErrors` names what's wrong
 * under each field on Post, and focus goes to the first. The card posts
 * through the outbox like a poll (`buildFindTimeMessage`, `postFindTime`), so
 * it queues offline.
 */
export function FindTimeForm({
  initialDraft,
  onDraftChange,
  onPost,
  onDone,
  onDiscard,
  now,
}: FindTimeFormProps) {
  const layout = "card";
  const field = fieldClass(layout);
  const ids = useId();
  const [draft, setDraft] = useState<FindTimeFormDraft>(initialDraft);
  useReportDraft(draft, onDraftChange);
  const [problems, setProblems] = useState<Problems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  // Set the moment Post is pressed, before `posting` reaches a render, so a
  // second click in the same batch can't queue the card twice.
  const sending = useRef(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const dateRefs = useRef(new Map<string, HTMLInputElement>());
  const clock = () => (now ? now() : new Date());

  const edit = (next: (current: FindTimeFormDraft) => FindTimeFormDraft) => {
    setDraft(next);
    setFailure(null);
  };
  const editRow = (
    index: number,
    key: string,
    patch: Partial<FindTimeDraftRow>,
  ) => {
    edit((current) => ({
      ...current,
      times: current.times.map((row) =>
        row.key === key ? { ...row, ...patch } : row,
      ),
    }));
    setProblems((previous) => {
      if (!previous.time?.[index] && !previous.times) return previous;
      const time = { ...previous.time };
      delete time[index];
      return { ...previous, time, times: undefined };
    });
  };
  const removeRow = (key: string) => {
    edit((current) => ({
      ...current,
      times: current.times.filter((row) => row.key !== key),
    }));
    // The rows below move up, so the per-row messages no longer line up.
    setProblems((previous) => ({ ...previous, time: undefined }));
  };

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (posting || sending.current) return;
    const at = clock();
    const startsAt = draft.times.map(findTimeRowInstant);
    const next = findTimeDraftErrors(
      { title: draft.title, note: draft.note, startsAt },
      at.getTime(),
    );
    setProblems(next);
    setFailure(null);
    if (next.title) return titleRef.current?.focus();
    const badRow = draft.times.findIndex((_, index) => next.time?.[index]);
    if (badRow >= 0) {
      return dateRefs.current.get(draft.times[badRow]!.key)?.focus();
    }
    if (next.times) return;
    if (next.note) return noteRef.current?.focus();
    sending.current = true;
    setPosting(true);
    const card = buildFindTimeMessage({
      title: draft.title,
      note: draft.note,
      durationMinutes: draft.durationMinutes,
      startsAt: startsAt.filter((value): value is string => value !== null),
      closesAt: findTimeClosesAt(draft.closes, at.getTime()),
    });
    const result = await onPost(card).catch(
      (): { ok: false; error: string } => ({
        ok: false,
        error: "Couldn't post Find a time. Try again.",
      }),
    );
    sending.current = false;
    setPosting(false);
    if (result.ok) {
      onDone();
      return;
    }
    setFailure(result.error);
  }

  return (
    <form
      className="grid gap-3"
      noValidate
      onSubmit={(event) => void submit(event)}
    >
      <div className="grid gap-1">
        <Label htmlFor={`${ids}-title`}>Title</Label>
        <Input
          ref={titleRef}
          id={`${ids}-title`}
          data-plus-autofocus
          className={field}
          value={draft.title}
          maxLength={FIND_TIME_TITLE_MAX_LENGTH}
          placeholder="Chapter meeting"
          aria-invalid={problems.title ? true : undefined}
          disabled={posting}
          onChange={(event) => {
            const title = event.target.value;
            edit((current) => ({ ...current, title }));
            setProblems((previous) =>
              previous.title ? { ...previous, title: undefined } : previous,
            );
          }}
        />
        {problems.title ? <FieldError>{problems.title}</FieldError> : null}
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm">Times</legend>
        {draft.times.map((row, index) => {
          const problem = problems.time?.[index];
          return (
            <div key={row.key} className="grid gap-1">
              <div className="flex items-center gap-1">
                <DateField
                  ref={(node) => {
                    if (node) dateRefs.current.set(row.key, node);
                    else dateRefs.current.delete(row.key);
                  }}
                  lean="ahead"
                  placeholder="e.g. Friday"
                  aria-label={`Time ${index + 1} date`}
                  className={field}
                  value={row.date}
                  aria-invalid={problem ? true : undefined}
                  disabled={posting}
                  onChange={(date) => editRow(index, row.key, { date })}
                />
                <TimeField
                  placeholder="7 PM"
                  aria-label={`Time ${index + 1} start`}
                  className={cn(field, "w-28 shrink-0")}
                  value={row.time}
                  aria-invalid={problem ? true : undefined}
                  disabled={posting}
                  onChange={(time) => editRow(index, row.key, { time })}
                />
                <IconButton
                  type="button"
                  label={`Remove time ${index + 1}`}
                  className="shrink-0"
                  disabled={
                    posting || draft.times.length <= FIND_TIME_OPTIONS_MIN
                  }
                  onClick={() => removeRow(row.key)}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </IconButton>
              </div>
              {problem ? <FieldError>{problem}</FieldError> : null}
            </div>
          );
        })}
        {draft.times.length < FIND_TIME_OPTIONS_MAX ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="justify-self-start"
            disabled={posting}
            onClick={() => {
              edit((current) => addFindTimeRow(current, clock()));
              setProblems((previous) =>
                previous.times ? { ...previous, times: undefined } : previous,
              );
            }}
          >
            + Add time
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">
            Find a time can propose up to {FIND_TIME_OPTIONS_MAX} times.
          </p>
        )}
        {problems.times ? <FieldError>{problems.times}</FieldError> : null}
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <div className="grid min-w-0 gap-1">
          <Label htmlFor={`${ids}-length`}>Length</Label>
          <Select
            value={String(draft.durationMinutes)}
            onValueChange={(value) =>
              edit((current) => ({
                ...current,
                durationMinutes: Number(value),
              }))
            }
            disabled={posting}
          >
            <SelectTrigger id={`${ids}-length`} className={field}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FIND_TIME_DURATION_CHOICES.map((choice) => (
                <SelectItem key={choice.minutes} value={String(choice.minutes)}>
                  {choice.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid min-w-0 gap-1">
          <Label htmlFor={`${ids}-closes`}>Answers close in</Label>
          <Select
            value={draft.closes}
            onValueChange={(value) =>
              edit((current) => ({
                ...current,
                closes: value as FindTimeCloseChoice,
              }))
            }
            disabled={posting}
          >
            <SelectTrigger id={`${ids}-closes`} className={field}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FIND_TIME_CLOSE_CHOICES.map((choice) => (
                <SelectItem key={choice.id} value={choice.id}>
                  {choice.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-1">
        <Label htmlFor={`${ids}-note`}>Details</Label>
        <Textarea
          ref={noteRef}
          id={`${ids}-note`}
          rows={2}
          value={draft.note}
          maxLength={FIND_TIME_NOTE_MAX_LENGTH}
          placeholder="Optional"
          aria-invalid={problems.note ? true : undefined}
          disabled={posting}
          onChange={(event) => {
            const note = event.target.value;
            edit((current) => ({ ...current, note }));
            setProblems((previous) =>
              previous.note ? { ...previous, note: undefined } : previous,
            );
          }}
        />
        {problems.note ? <FieldError>{problems.note}</FieldError> : null}
      </div>

      {failure ? <FieldError>{failure}</FieldError> : null}

      <FormFooter layout={layout} onCancel={onDiscard} cancelDisabled={posting}>
        <Button type="submit" size={primarySize(layout)} disabled={posting}>
          {posting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {posting ? "Posting…" : "Post Find a time"}
        </Button>
      </FormFooter>
    </form>
  );
}
