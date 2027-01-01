"use client";

import type {
  DispatchResult,
  EventInput,
  TaskInput,
} from "@repo/chat-core/dispatch";
import { canSendAgain } from "@repo/chat-core/failed-send-notice";
import {
  addPollOption,
  canAddPollOption,
  canRemovePollOption,
  checkPollDraft,
  closesAtFor,
  emptyPollDraft,
  POLL_CLOSE_CHOICES,
  pollDraftUnmet,
  removePollOption,
  setPollOption,
  type PollCloseChoice,
  type PollDraft,
} from "@repo/chat-core/poll-draft";
import { buildPollMessage, type PollPayload } from "@repo/chat-core/polls";
import { useCreateDraft, type CreateKind } from "@repo/hooks/create-drafts";
import {
  COMPOSER_CARD_WORDS,
  CREATE_CARD_WORDS,
  POLL_OPTION_MAX_LENGTH,
  POLL_QUESTION_MAX_LENGTH,
} from "@repo/validation";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import { pollFormComposerCard } from "@repo/hooks/composer-form-cards";
import type { PostFindTime } from "@repo/hooks/use-find-time-form";
import type { TaskFormChat } from "@repo/hooks/use-task-form";
import { NewEventPane, type EventFormChat } from "../events/event-form";
import { FindTimePane } from "./find-time-pane";
import { NewTaskPane } from "../tasks/task-form";
import { TextField } from "@repo/ui/web/field";
import { FormPane, PropertyRow, useFocusFirst } from "../ui/form-pane";
import type { OwnPanePlace } from "../ui/pane-frame";
import { FormTitle } from "@repo/ui/web/form-title";
import { IconButton } from "@repo/ui/web/icon-button";
import { Picker } from "@repo/ui/web/picker";
import { LinkButton } from "@repo/ui/web/link-button";
import { Switch } from "@repo/ui/web/switch";
import { toast } from "@repo/ui/web/toast";
import { useUnsavedGuard } from "@repo/ui/web/unsaved-guard";

/** What each form posts through: `useChatChannel`'s writes, for this conversation. */
export type CreatePosts = {
  poll: (poll: {
    content: string;
    payload: PollPayload;
  }) => Promise<
    | { ok: true; warning?: string }
    | { ok: false; error: string; cause?: unknown }
  >;
  event: (input: EventInput) => Promise<DispatchResult>;
  task: (input: TaskInput) => Promise<DispatchResult>;
  /** Find a time, from its own row or from New event. */
  findTime: PostFindTime;
};

/**
 * The plus's Poll, Event, Find a time and Task (R6Composer, #6450 step 3c),
 * each in the pane beside the conversation, where a thread or the details open: a form
 * docks in place, never over the chat, and a dialog is for a short question
 * only (frapp-ui.md § Dialog). No board draws the forms, so each is the one
 * create form: a borderless title, then property rows, each opening its picker
 * in place, and one main button in the header that names the thing ("Create
 * poll"), greyed with its reason until the form is ready. They post what
 * today's plus posts, through the same writes, so the cards 3a draws read them:
 * a poll through the outbox like a message, an event and a task as `/event` and
 * `/task` make them.
 *
 * The draft is kept per conversation while the form is away (a thread takes
 * the pane, another conversation opens) and says "Draft restored" when it
 * comes back; the X asks before it throws work away.
 */
export function CreatePane({
  kind,
  channelId,
  viewerId,
  posts,
  stage,
  editing,
  onClose,
  back,
}: {
  kind: CreateKind;
  channelId: string;
  viewerId: string | null;
  posts: CreatePosts;
  /**
   * Puts what the form holds in the composer as a card, made on Send there
   * (#8187), in place of posting it now.
   */
  stage?: (card: ComposerCard | null) => void;
  /** The waiting card's own draft, opened again by its pencil. */
  editing?: unknown;
  onClose: () => void;
  /** In a narrow window, back to the conversation. The draft stays. */
  back?: { to: string; onBack: () => void };
}) {
  const place = back ? "over" : "beside";
  const props = { channelId, viewerId, onClose, back, place } as const;
  if (kind === "poll") {
    return (
      <PollForm
        {...props}
        post={posts.poll}
        stage={stage}
        editing={editing as PollDraft | undefined}
      />
    );
  }
  // Event and Task are Calendar's own forms (3A9, #7008), posting their
  // card here when the thing can carry one.
  if (kind === "event") {
    return (
      <NewEventPane
        chat={{
          channelId,
          post: posts.event,
          findTime: posts.findTime,
          stage,
          editing: editing as EventFormChat["editing"],
        }}
        viewerId={viewerId}
        onClose={onClose}
        back={back}
        place={place}
      />
    );
  }
  if (kind === "find_time") {
    return <FindTimePane {...props} post={posts.findTime} />;
  }
  return (
    <NewTaskPane
      chat={{
        channelId,
        post: posts.task,
        stage,
        editing: editing as TaskFormChat["editing"],
      }}
      viewerId={viewerId}
      onClose={onClose}
      back={back}
      place={place}
    />
  );
}

type FormProps = {
  channelId: string;
  viewerId: string | null;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
  place?: OwnPanePlace;
};

function PollForm({
  post,
  stage,
  editing: opened,
  ...form
}: FormProps & {
  post: CreatePosts["poll"];
  stage?: (card: ComposerCard | null) => void;
  editing?: PollDraft;
}) {
  const kept = useCreateDraft<PollDraft>(
    { ...form, onDone: form.onClose, editing: opened },
    "poll",
    emptyPollDraft,
  );
  const editing = opened !== undefined;
  const { draft } = kept;
  const guard = useUnsavedGuard({ changed: kept.changed });
  const titleRef = useFocusFirst();
  const closes = draft.closes;
  const checked = checkPollDraft(draft);
  const unmet =
    pollDraftUnmet(draft, checked) ??
    (editing && !kept.touched ? COMPOSER_CARD_WORDS.unchanged : null);

  const submit = () => {
    if (!checked.ok) return;
    if (stage) {
      // Waits in the composer; the poll is made when that message is sent.
      const card = pollFormComposerCard(
        {
          question: checked.question,
          options: checked.options,
          closes,
          multiple: draft.multiple,
        },
        new Date(),
      );
      kept.stage((held) => stage({ ...card, draft: held }));
      return;
    }
    void kept.send(async () => {
      const result = await post(
        buildPollMessage({
          question: checked.question,
          options: checked.options,
          closesAt: closesAtFor(closes, new Date()),
          multiple: draft.multiple,
        }),
      );
      if (!result.ok)
        return {
          line: result.error || CREATE_CARD_WORDS.postFailed,
          retry: canSendAgain(result.cause),
        };
      // Posted, but this device couldn't finish saving it: said until
      // closed, so nobody posts it twice.
      if (result.warning)
        toast({
          line: result.warning,
          track: "create-pane: result warning",
          lasting: true,
        });
      return null;
    });
  };

  return (
    <FormPane
      track="Create in chat: submit"
      heading={
        editing
          ? COMPOSER_CARD_WORDS.editTitle.poll
          : CREATE_CARD_WORDS.pollTitle
      }
      actionLabel={
        editing
          ? COMPOSER_CARD_WORDS.update
          : stage
            ? COMPOSER_CARD_WORDS.addToMessage
            : CREATE_CARD_WORDS.createPoll
      }
      unmet={unmet}
      pending={kept.posting}
      onAction={submit}
      onClose={() => {
        // Closing Edit poll drops its changes; the waiting card stays as it was.
        kept.drop();
        form.onClose();
      }}
      back={form.back}
      place={form.place}
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      guard={guard}
      title={
        <FormTitle
          ref={titleRef}
          value={draft.question}
          maxLength={POLL_QUESTION_MAX_LENGTH}
          label={CREATE_CARD_WORDS.question}
          onChange={(title) => kept.update({ ...draft, question: title })}
        />
      }
    >
      <PropertyRow label={CREATE_CARD_WORDS.options} stacked>
        <ol className="fr:m-0 fr:flex fr:w-full fr:list-none fr:flex-col fr:gap-1.5 fr:p-0">
          {draft.options.map((option, index) => (
            <li key={option.key} className="fr:flex fr:items-center fr:gap-1.5">
              <div className="fr:min-w-0 fr:flex-1">
                <TextField
                  size="base"
                  value={option.text}
                  maxLength={POLL_OPTION_MAX_LENGTH}
                  aria-label={CREATE_CARD_WORDS.option(index + 1)}
                  placeholder={CREATE_CARD_WORDS.option(index + 1)}
                  onChange={(event) =>
                    kept.update(
                      setPollOption(draft, option.key, event.target.value),
                    )
                  }
                />
              </div>
              {canRemovePollOption(draft) ? (
                <IconButton
                  symbol="close"
                  track="create-pane: remove option"
                  size="small"
                  label={CREATE_CARD_WORDS.removeOption(index + 1)}
                  onClick={() =>
                    kept.update(removePollOption(draft, option.key))
                  }
                />
              ) : null}
            </li>
          ))}
        </ol>
        {canAddPollOption(draft) ? (
          <div className="fr:flex fr:self-start">
            <LinkButton
              label={CREATE_CARD_WORDS.addOption}
              onClick={() => kept.update(addPollOption(draft))}
            />
          </div>
        ) : null}
      </PropertyRow>
      <PropertyRow label={CREATE_CARD_WORDS.closes}>
        <Picker<PollCloseChoice>
          label={CREATE_CARD_WORDS.closes}
          value={closes}
          options={POLL_CLOSE_CHOICES.map((choice) => ({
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
    </FormPane>
  );
}
