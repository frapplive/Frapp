"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as Sentry from "@sentry/nextjs";
import { X } from "lucide-react";
import type {
  DispatchResult,
  EventInput,
  TaskInput,
} from "@repo/chat-core/dispatch";
import {
  checkEventQuickDraft,
  eventEndFollowing,
  eventQuickDraftFrom,
  type EventQuickDraft,
} from "@repo/chat-core/event-quick-draft";
import {
  addPollOption,
  canAddPollOption,
  canRemovePollOption,
  checkPollDraft,
  closesAtFor,
  emptyPollDraft,
  pollCloseChoicesFor,
  removePollOption,
  setPollOption,
  type PollCloseChoice,
  type PollDraft,
} from "@repo/chat-core/poll-draft";
import { buildPollMessage, type PollPayload } from "@repo/chat-core/polls";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  CREATE_CARD_WORDS,
  EVENT_NAME_MAX_LENGTH,
  POLL_OPTION_MAX_LENGTH,
  POLL_QUESTION_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
} from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { Face } from "../ui/face";
import { TextField } from "../ui/field";
import { IconButton } from "../ui/icon-button";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker, type PickerOption } from "../ui/picker";
import { Group } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { Switch } from "../ui/switch";
import { TimeField } from "../ui/time-field";
import { toast } from "../ui/toast";
import { usePaidWriteHold } from "./chapter-modules";
import { DraftRestored, useUnsavedGuard } from "../ui/unsaved-guard";
import {
  keepCreateDraft,
  keptCreateDraft,
  type CreateKind,
} from "./create-drafts";

/** What each form posts through: `useChatChannel`'s writes, for this conversation. */
export type CreatePosts = {
  poll: (poll: {
    content: string;
    payload: PollPayload;
  }) => Promise<{ ok: true; warning?: string } | { ok: false; error: string }>;
  event: (input: EventInput) => Promise<DispatchResult>;
  task: (input: TaskInput) => Promise<DispatchResult>;
};

type TaskDraft = {
  title: string;
  assigneeId: string | null;
  due: string | null;
};

const TITLE_CLASS =
  "fr:w-full fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-title fr:font-semibold fr:text-text fr:outline-none fr:placeholder:text-text-faint";
/** A row's name on the left and its value on the right, as the details pane draws a setting. */
const ROW_CLASS =
  "fr:flex fr:min-h-row fr:items-center fr:justify-between fr:gap-3 fr:border-t fr:border-line fr:px-4 fr:py-2 fr:first:border-t-0";
/** A row whose value is a list (a poll's options) puts it under its name. */
const ROW_STACKED_CLASS =
  "fr:flex fr:flex-col fr:gap-2 fr:border-t fr:border-line fr:px-4 fr:py-3 fr:first:border-t-0";
const ROW_LABEL_CLASS = "fr:shrink-0 fr:text-label fr:text-text-muted";

/** One property row: its name, then its value's control (rulebook § 2). */
function PropertyRow({
  label,
  stacked = false,
  children,
}: {
  label: string;
  stacked?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={stacked ? ROW_STACKED_CLASS : ROW_CLASS}>
      <span className={ROW_LABEL_CLASS}>{label}</span>
      <div
        className={cn(
          "fr:flex fr:min-w-0 fr:items-center fr:gap-1.5",
          stacked ? "fr:flex-col fr:items-stretch" : "fr:justify-end",
        )}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * The plus's Poll, Event and Task (R6Composer, #6450 step 3c), each in the
 * pane beside the conversation, where a thread or the details open: a form
 * docks in place, never over the chat (rulebook § 2, "No overlay side
 * cards"), and a dialog is for a short question only (frapp-ui.md § Dialog).
 * No board draws the forms, so each follows the rulebook's create form: a
 * borderless title, then property rows, each opening its picker in place,
 * and one main button in the header that names the thing ("Create poll"),
 * greyed with its reason until the form is ready (rulebook § 9, principle
 * 13). They post what today's plus posts, through the same writes, so the
 * cards 3a draws read them: a poll through the outbox like a message, an
 * event and a task as `/event` and `/task` make them.
 *
 * The draft is kept per conversation while the form is away (a thread takes
 * the pane, another conversation opens) and says "Draft restored" when it
 * comes back; the X asks before it throws work away (principle 21).
 */
export function CreatePane({
  kind,
  channelId,
  viewerId,
  posts,
  canCloseEarly,
  onClose,
  back,
}: {
  kind: CreateKind;
  channelId: string;
  viewerId: string | null;
  posts: CreatePosts;
  /**
   * Whether "Doesn't close" is offered: `polls:create`, today's rule on
   * both clients (`pollCloseChoicesFor`). Its old reason, that only such a
   * member could close a poll, went with #4046; removing the gate is #4385.
   */
  canCloseEarly: boolean;
  onClose: () => void;
  /** In a narrow window, back to the conversation. The draft stays. */
  back?: { to: string; onBack: () => void };
}) {
  const props = { channelId, viewerId, onClose, back };
  if (kind === "poll") {
    return (
      <PollForm {...props} post={posts.poll} canCloseEarly={canCloseEarly} />
    );
  }
  if (kind === "event") return <EventForm {...props} post={posts.event} />;
  return <TaskForm {...props} post={posts.task} />;
}

type FormProps = {
  channelId: string;
  viewerId: string | null;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
};

/**
 * A form's draft: the kept one or `blank`, kept on every change, with
 * whether it opened kept, what Discard does with it, and its post.
 */
function useCreateDraft<T>(
  { viewerId, channelId, onClose }: FormProps,
  kind: CreateKind,
  blank: () => T,
) {
  const [kept] = useState(() => keptCreateDraft<T>(viewerId, channelId, kind));
  const [draft, setDraft] = useState<T>(() => kept ?? blank());
  const [restored, setRestored] = useState(kept !== undefined);
  const [touched, setTouched] = useState(false);
  const update = (next: T) => {
    setTouched(true);
    setDraft(next);
    keepCreateDraft(viewerId, channelId, kind, next);
  };
  const drop = () => keepCreateDraft(viewerId, channelId, kind, undefined);
  const [posting, setPosting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Whether this form still holds the pane when its post answers.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  /**
   * Posts the draft: `run` answers what refused it, or `null`. The draft is
   * let go at once, so the form opened again while the post is on its way
   * starts blank rather than posting it twice, and comes back if the post
   * is refused. The pane closes only while this form still holds it: a post
   * answering after the member moved on (a search, another form) leaves
   * what they opened alone.
   */
  const send = async (run: () => Promise<string | null>) => {
    if (posting) return;
    setPosting(true);
    setFailure(null);
    const sent = draft;
    drop();
    const refused = await run();
    if (refused && keptCreateDraft(viewerId, channelId, kind) === undefined) {
      keepCreateDraft(viewerId, channelId, kind, sent);
    }
    if (!mounted.current) return;
    setPosting(false);
    if (refused) setFailure(refused);
    else onClose();
  };
  return {
    draft,
    update,
    restored,
    posting,
    failure,
    send,
    /** Whether the X would throw work away. */
    changed: restored || touched,
    discard: () => {
      drop();
      setTouched(false);
      setRestored(false);
      setDraft(blank());
    },
    drop,
  };
}

/**
 * The frame every form shares: the header with its title, its main button
 * and its X, then the borderless title and the rows, with what went wrong
 * on the last press under the title.
 */
function CreateFrame({
  heading,
  actionLabel,
  unmet,
  pending,
  onAction,
  onClose,
  back,
  restored,
  onDiscard,
  failure,
  title,
  children,
  guard,
}: {
  heading: string;
  /** The main button's words: "Create poll". */
  actionLabel: string;
  /** Why it can't be pressed yet, or `null`. */
  unmet: string | null;
  pending: boolean;
  onAction: () => void;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
  restored: boolean;
  onDiscard: () => void;
  failure: string | null;
  title: ReactNode;
  children: ReactNode;
  guard: ReturnType<typeof useUnsavedGuard>;
}) {
  const reasonId = useId();
  return (
    <Pane width={back ? "fill" : "side"} aria-label={heading}>
      <PaneHeader
        title={heading}
        back={back}
        action={
          <Button
            variant="main"
            size="small"
            unmet={unmet}
            pending={pending}
            aria-describedby={unmet ? reasonId : undefined}
            onClick={onAction}
          >
            {actionLabel}
          </Button>
        }
        onClose={() => guard.attempt(onClose)}
        compact
      />
      <PaneBody className="fr:gap-4">
        {restored ? <DraftRestored onDiscard={onDiscard} /> : null}
        {title}
        {failure ? (
          <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
            {failure}
          </p>
        ) : null}
        <Group>{children}</Group>
      </PaneBody>
      {/* The main button's reason, read with it whether or not its word shows. */}
      <span id={reasonId} hidden>
        {unmet}
      </span>
      {guard.dialog}
    </Pane>
  );
}

/** Puts the cursor in the form's title as it opens. */
function useFocusFirst() {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}

function PollForm({
  post,
  canCloseEarly,
  ...form
}: FormProps & { post: CreatePosts["poll"]; canCloseEarly: boolean }) {
  const kept = useCreateDraft<PollDraft>(form, "poll", emptyPollDraft);
  const { draft } = kept;
  const guard = useUnsavedGuard({ changed: kept.changed });
  const titleRef = useFocusFirst();
  const choices = pollCloseChoicesFor(canCloseEarly);
  // A kept "Doesn't close" from a role that has since lost closing.
  const closes = choices.some((choice) => choice.id === draft.closes)
    ? draft.closes
    : "1d";
  const checked = checkPollDraft(draft);
  const unmet = checked.ok
    ? null
    : (checked.problem ??
      (draft.question.trim()
        ? CREATE_CARD_WORDS.needsOptions
        : CREATE_CARD_WORDS.needsQuestion));

  const submit = () => {
    if (!checked.ok) return;
    void kept.send(async () => {
      const result = await post(
        buildPollMessage({
          question: checked.question,
          options: checked.options,
          closesAt: closesAtFor(closes, new Date()),
          multiple: draft.multiple,
        }),
      );
      if (!result.ok) return result.error || CREATE_CARD_WORDS.postFailed;
      // Posted, but this device couldn't finish saving it: said until
      // closed, so nobody posts it twice.
      if (result.warning) toast({ line: result.warning, lasting: true });
      return null;
    });
  };

  return (
    <CreateFrame
      heading={CREATE_CARD_WORDS.pollTitle}
      actionLabel={CREATE_CARD_WORDS.createPoll}
      unmet={unmet}
      pending={kept.posting}
      onAction={submit}
      onClose={() => {
        kept.drop();
        form.onClose();
      }}
      back={form.back}
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      guard={guard}
      title={
        <input
          ref={titleRef}
          value={draft.question}
          maxLength={POLL_QUESTION_MAX_LENGTH}
          aria-label={CREATE_CARD_WORDS.question}
          placeholder={CREATE_CARD_WORDS.question}
          onChange={(event) =>
            kept.update({ ...draft, question: event.target.value })
          }
          className={TITLE_CLASS}
        />
      }
    >
      <PropertyRow label={CREATE_CARD_WORDS.options} stacked>
        <ol className="fr:m-0 fr:flex fr:w-full fr:list-none fr:flex-col fr:gap-1.5 fr:p-0">
          {draft.options.map((option, index) => (
            <li key={option.key} className="fr:flex fr:items-center fr:gap-1.5">
              <TextField
                size="small"
                value={option.text}
                maxLength={POLL_OPTION_MAX_LENGTH}
                aria-label={CREATE_CARD_WORDS.option(index + 1)}
                placeholder={CREATE_CARD_WORDS.option(index + 1)}
                onChange={(event) =>
                  kept.update(
                    setPollOption(draft, option.key, event.target.value),
                  )
                }
                className="fr:min-w-0 fr:flex-1"
              />
              {canRemovePollOption(draft) ? (
                <IconButton
                  size="small"
                  label={CREATE_CARD_WORDS.removeOption(index + 1)}
                  onClick={() =>
                    kept.update(removePollOption(draft, option.key))
                  }
                >
                  <X aria-hidden="true" />
                </IconButton>
              ) : null}
            </li>
          ))}
        </ol>
        {canAddPollOption(draft) ? (
          <LinkButton
            onClick={() => kept.update(addPollOption(draft))}
            className="fr:self-start"
          >
            {CREATE_CARD_WORDS.addOption}
          </LinkButton>
        ) : null}
      </PropertyRow>
      <PropertyRow label={CREATE_CARD_WORDS.closes}>
        <Picker<PollCloseChoice>
          label={CREATE_CARD_WORDS.closes}
          value={closes}
          options={choices.map((choice) => ({
            value: choice.id,
            label: choice.label,
          }))}
          onChange={(next) => kept.update({ ...draft, closes: next })}
        />
      </PropertyRow>
      <PropertyRow label={CREATE_CARD_WORDS.multiple}>
        <Switch
          label={CREATE_CARD_WORDS.multiple}
          checked={draft.multiple}
          onCheckedChange={(multiple) => kept.update({ ...draft, multiple })}
        />
      </PropertyRow>
    </CreateFrame>
  );
}

/**
 * A post through `postEvent` or `postTask`, read as today's plus reads it:
 * a refusal keeps the form open and says why; a write that committed with
 * a lost card, or whose answer was lost, closes the form and says so, so
 * nobody makes it twice. A throw comes from cache bookkeeping after the
 * request went out, so it reads as unconfirmed, never as failed.
 */
async function postFromForm(
  form: "event" | "task",
  post: () => Promise<DispatchResult>,
  unconfirmed: string,
): Promise<string | null> {
  let result: DispatchResult;
  try {
    result = await post();
  } catch (error) {
    Sentry.captureException(error, { tags: { plus_menu_form: form } });
    result = { ok: true, unconfirmed: true };
  }
  if (!result.ok) return result.error || CREATE_CARD_WORDS.postFailed;
  // Neither can be pieced together later, so each stays until closed.
  if (result.unconfirmed) {
    toast({ line: result.warning ?? unconfirmed, lasting: true });
  } else if (result.warning) {
    toast({ line: result.warning, lasting: true });
  }
  return null;
}

function EventForm({
  post,
  ...form
}: FormProps & { post: CreatePosts["event"] }) {
  const kept = useCreateDraft<EventQuickDraft>(form, "event", () =>
    eventQuickDraftFrom(),
  );
  const { draft } = kept;
  const guard = useUnsavedGuard({ changed: kept.changed });
  const titleRef = useFocusFirst();
  const paid = usePaidWriteHold();
  const checked = checkEventQuickDraft(draft);
  // An event is a paid write (#841): a lapsed chapter or a dropped
  // connection says so before anything is pressed, as today's form does.
  const unmet = paid.hold ?? (checked.ok ? null : checked.problem);

  const submit = () => {
    if (!checked.ok || unmet || paid.loading) return;
    void kept.send(() =>
      postFromForm(
        "event",
        () => post(checked.input),
        CREATE_CARD_WORDS.eventUnconfirmed,
      ),
    );
  };

  return (
    <CreateFrame
      heading={CREATE_CARD_WORDS.eventTitle}
      actionLabel={CREATE_CARD_WORDS.createEvent}
      unmet={unmet}
      pending={kept.posting || paid.loading}
      onAction={submit}
      onClose={() => {
        kept.drop();
        form.onClose();
      }}
      back={form.back}
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      guard={guard}
      title={
        <input
          ref={titleRef}
          value={draft.name}
          maxLength={EVENT_NAME_MAX_LENGTH}
          aria-label={CREATE_CARD_WORDS.eventName}
          placeholder={CREATE_CARD_WORDS.eventName}
          onChange={(event) =>
            kept.update({ ...draft, name: event.target.value })
          }
          className={TITLE_CLASS}
        />
      }
    >
      <PropertyRow label={CREATE_CARD_WORDS.day}>
        <DateField
          label={CREATE_CARD_WORDS.day}
          value={draft.date || null}
          onChange={(date) => kept.update({ ...draft, date })}
        />
      </PropertyRow>
      <PropertyRow label={CREATE_CARD_WORDS.starts}>
        <TimeField
          label={CREATE_CARD_WORDS.starts}
          value={draft.startTime || null}
          onChange={(startTime) =>
            kept.update({
              ...draft,
              startTime,
              endTime: eventEndFollowing(draft, startTime),
            })
          }
        />
      </PropertyRow>
      <PropertyRow label={CREATE_CARD_WORDS.ends}>
        <TimeField
          label={CREATE_CARD_WORDS.ends}
          value={draft.endTime || null}
          anchor={draft.startTime || undefined}
          onChange={(endTime) => kept.update({ ...draft, endTime })}
        />
      </PropertyRow>
    </CreateFrame>
  );
}

function TaskForm({
  post,
  ...form
}: FormProps & { post: CreatePosts["task"] }) {
  const kept = useCreateDraft<TaskDraft>(form, "task", () => ({
    title: "",
    assigneeId: null,
    due: null,
  }));
  const { draft } = kept;
  const guard = useUnsavedGuard({ changed: kept.changed });
  const titleRef = useFocusFirst();
  const names = useMemberDisplayNames();
  const people = useMemo(
    (): PickerOption<string>[] =>
      Object.entries(names.byId)
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(({ id, name }) => ({
          value: id,
          label: id === form.viewerId ? CREATE_CARD_WORDS.you(name) : name,
          lead: (
            <Face
              name={name}
              src={names.avatarFor(id)}
              tint={names.avatarTintFor(id)}
              size="small"
            />
          ),
        })),
    [names, form.viewerId],
  );
  const paid = usePaidWriteHold();
  const title = draft.title.trim();
  // A task is a paid write (#841), as an event is.
  const unmet =
    paid.hold ??
    (!title
      ? CREATE_CARD_WORDS.needsTaskName
      : !draft.assigneeId
        ? CREATE_CARD_WORDS.needsAssignee
        : null);

  const submit = () => {
    const assignee = draft.assigneeId;
    if (unmet || paid.loading || !assignee) return;
    void kept.send(() =>
      postFromForm(
        "task",
        () => post({ title, assignee_id: assignee, due_date: draft.due }),
        CREATE_CARD_WORDS.taskUnconfirmed,
      ),
    );
  };

  return (
    <CreateFrame
      heading={CREATE_CARD_WORDS.taskTitle}
      actionLabel={CREATE_CARD_WORDS.createTask}
      unmet={unmet}
      pending={kept.posting || paid.loading}
      onAction={submit}
      onClose={() => {
        kept.drop();
        form.onClose();
      }}
      back={form.back}
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      guard={guard}
      title={
        <input
          ref={titleRef}
          value={draft.title}
          maxLength={TASK_TITLE_MAX_LENGTH}
          aria-label={CREATE_CARD_WORDS.taskName}
          placeholder={CREATE_CARD_WORDS.taskName}
          onChange={(event) =>
            kept.update({ ...draft, title: event.target.value })
          }
          className={TITLE_CLASS}
        />
      }
    >
      <PropertyRow label={CREATE_CARD_WORDS.assignee}>
        <Picker<string>
          label={CREATE_CARD_WORDS.assignee}
          placeholder={CREATE_CARD_WORDS.pickAssignee}
          value={draft.assigneeId}
          options={people}
          onChange={(assigneeId) => kept.update({ ...draft, assigneeId })}
        />
      </PropertyRow>
      <PropertyRow label={CREATE_CARD_WORDS.due}>
        <DateField
          label={CREATE_CARD_WORDS.due}
          placeholder={CREATE_CARD_WORDS.addDue}
          value={draft.due}
          onChange={(due) => kept.update({ ...draft, due })}
        />
        {draft.due ? (
          <IconButton
            size="small"
            label={CREATE_CARD_WORDS.clearDue}
            onClick={() => kept.update({ ...draft, due: null })}
          >
            <X aria-hidden="true" />
          </IconButton>
        ) : null}
      </PropertyRow>
    </CreateFrame>
  );
}
