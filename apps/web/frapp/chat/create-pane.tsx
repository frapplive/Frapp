"use client";

import type {
  DispatchResult,
  EventInput,
  TaskInput,
} from "@repo/chat-core/dispatch";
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
  CREATE_CARD_WORDS,
  POLL_OPTION_MAX_LENGTH,
  POLL_QUESTION_MAX_LENGTH,
} from "@repo/validation";
import { NewEventPane } from "../events/event-form";
import { S } from "../ui/symbol";
import type { PostFindTime } from "./find-time-pane";
import { NewTaskPane } from "../tasks/task-form";
import { TextField } from "../ui/field";
import { FormPane, FormTitle, PropertyRow, useFocusFirst } from "../ui/form-pane";
import { IconButton } from "../ui/icon-button";
import { Picker } from "../ui/picker";
import { LinkButton } from "../ui/section-header";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";

/** What each form posts through: `useChatChannel`'s writes, for this conversation. */
export type CreatePosts = {
  poll: (poll: {
    content: string;
    payload: PollPayload;
  }) => Promise<{ ok: true; warning?: string } | { ok: false; error: string }>;
  event: (input: EventInput) => Promise<DispatchResult>;
  task: (input: TaskInput) => Promise<DispatchResult>;
  /** Find a time, inside New event. */
  findTime: PostFindTime;
};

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
  onClose,
  back,
}: {
  kind: CreateKind;
  channelId: string;
  viewerId: string | null;
  posts: CreatePosts;
  onClose: () => void;
  /** In a narrow window, back to the conversation. The draft stays. */
  back?: { to: string; onBack: () => void };
}) {
  const props = { channelId, viewerId, onClose, back };
  if (kind === "poll") {
    return <PollForm {...props} post={posts.poll} />;
  }
  // Event and Task are Calendar's own forms (3A9, #7008), posting their
  // card here when the thing can carry one.
  if (kind === "event") {
    return (
      <NewEventPane
        chat={{ channelId, post: posts.event, findTime: posts.findTime }}
        viewerId={viewerId}
        onClose={onClose}
        back={back}
      />
    );
  }
  return (
    <NewTaskPane
      chat={{ channelId, post: posts.task }}
      viewerId={viewerId}
      onClose={onClose}
      back={back}
    />
  );
}

type FormProps = {
  channelId: string;
  viewerId: string | null;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
};

function PollForm({
  post,
  ...form
}: FormProps & { post: CreatePosts["poll"] }) {
  const kept = useCreateDraft<PollDraft>(
    { ...form, onDone: form.onClose },
    "poll",
    emptyPollDraft,
  );
  const { draft } = kept;
  const guard = useUnsavedGuard({ changed: kept.changed });
  const titleRef = useFocusFirst();
  const closes = draft.closes;
  const checked = checkPollDraft(draft);
  const unmet = pollDraftUnmet(draft, checked);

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
    <FormPane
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
        <FormTitle
          ref={titleRef}
          value={draft.question}
          maxLength={POLL_QUESTION_MAX_LENGTH}
          aria-label={CREATE_CARD_WORDS.question}
          placeholder={CREATE_CARD_WORDS.question}
          onChange={(event) =>
            kept.update({ ...draft, question: event.target.value })
          }
        />
      }
    >
      <PropertyRow label={CREATE_CARD_WORDS.options} stacked>
        <ol className="fr:m-0 fr:flex fr:w-full fr:list-none fr:flex-col fr:gap-1.5 fr:p-0">
          {draft.options.map((option, index) => (
            <li key={option.key} className="fr:flex fr:items-center fr:gap-1.5">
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
                  <S.close aria-hidden="true" />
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
