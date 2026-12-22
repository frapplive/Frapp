"use client";

import { useState } from "react";
import * as Sentry from "@sentry/nextjs";
import {
  addFindTimeRow,
  checkFindTimeForm,
  emptyFindTimeDraft,
  FIND_TIME_FORM_WORDS,
  type FindTimeFormDraft,
} from "@repo/chat-core/find-time-draft";
import { canSendAgain } from "@repo/chat-core/failed-send-notice";
import {
  buildFindTimeMessage,
  FIND_TIME_CLOSE_CHOICES,
  FIND_TIME_DURATION_CHOICES,
  FIND_TIME_NOTE_MAX_LENGTH,
  FIND_TIME_OPTIONS_MAX,
  FIND_TIME_OPTIONS_MIN,
  FIND_TIME_TITLE_MAX_LENGTH,
  findTimeClosesAt,
  type FindTimeCloseChoice,
  type FindTimePayload,
} from "@repo/chat-core/find-times";
import { useViewerUserId } from "@repo/hooks";
import { useCreateDraft } from "@repo/hooks/create-drafts";
import { DateField } from "../ui/date-field";
import { TextArea } from "../ui/field";
import {
  FormPane,
  FormTitle,
  PropertyRow,
  useFocusFirst,
} from "../ui/form-pane";
import { IconButton } from "../ui/icon-button";
import { Picker } from "../ui/picker";
import { LinkButton } from "../ui/section-header";
import { S } from "../ui/symbol";
import { TimeField } from "../ui/time-field";
import { toast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";

/** How a Find a time card posts: `useChatChannel`'s `sendFindTime`. */
export type PostFindTime = (card: {
  content: string;
  payload: FindTimePayload;
}) => Promise<
  { ok: true; warning?: string } | { ok: false; error: string; cause?: unknown }
>;

/**
 * Find a time, inside New event (Paul, 12-07: it stays there, never its
 * own row on the plus): a few times to vote on, posted into the
 * conversation New event was opened from. Carried over from today's form
 * (`components/chat/find-time-form.tsx`); its draft is
 * `@repo/chat-core/find-time-draft`, which both apps hold. Its own draft is
 * kept per conversation under the event's kind's neighbour key, so going
 * back to New event and here again keeps both.
 */
export function FindTimePane({
  channelId,
  post,
  onBackToEvent,
  onClose,
  back,
}: {
  channelId: string;
  post: PostFindTime;
  onBackToEvent: () => void;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
}) {
  const viewerId = useViewerUserId();
  const kept = useCreateDraft<FindTimeFormDraft>(
    { viewerId, channelId: `${channelId}:find-time`, onDone: onClose },
    "event",
    () => emptyFindTimeDraft(),
  );
  const { draft } = kept;
  const guard = useUnsavedGuard({ changed: kept.changed });
  const titleRef = useFocusFirst();
  const [problems, setProblems] = useState<
    Extract<ReturnType<typeof checkFindTimeForm>, { ok: false }>["problems"]
  >({});
  const update = (next: FindTimeFormDraft) => {
    setProblems({});
    kept.update(next);
  };

  const submit = () => {
    const now = new Date();
    const checked = checkFindTimeForm(draft, now);
    if (!checked.ok) {
      setProblems(checked.problems);
      return;
    }
    void kept.send(async () => {
      const result = await post(
        buildFindTimeMessage({
          title: draft.title,
          note: draft.note,
          durationMinutes: draft.durationMinutes,
          startsAt: checked.startsAt,
          closesAt: findTimeClosesAt(draft.closes, now.getTime()),
        }),
      ).catch((error: unknown) => {
        Sentry.captureException(error, {
          tags: { plus_menu_form: "find_time" },
        });
        return {
          ok: false as const,
          error: FIND_TIME_FORM_WORDS.failed,
          cause: error,
        };
      });
      if (!result.ok)
        return {
          line: result.error || FIND_TIME_FORM_WORDS.failed,
          retry: canSendAgain(result.cause),
        };
      if (result.warning)
        toast({
          line: result.warning,
          track: "find-time-pane: result warning",
          lasting: true,
        });
      return null;
    });
  };

  return (
    <FormPane
      track="Find a time: send"
      heading={FIND_TIME_FORM_WORDS.title}
      actionLabel={FIND_TIME_FORM_WORDS.send}
      unmet={null}
      pending={kept.posting}
      onAction={submit}
      onClose={() => {
        kept.drop();
        onClose();
      }}
      back={back}
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      guard={guard}
      title={
        <>
          <LinkButton
            size="meta"
            className="fr:self-start"
            onClick={onBackToEvent}
          >
            {FIND_TIME_FORM_WORDS.backToEvent}
          </LinkButton>
          <FormTitle
            ref={titleRef}
            value={draft.title}
            maxLength={FIND_TIME_TITLE_MAX_LENGTH}
            aria-label={FIND_TIME_FORM_WORDS.name}
            placeholder={FIND_TIME_FORM_WORDS.name}
            onChange={(event) =>
              update({ ...draft, title: event.target.value })
            }
          />
          {problems.title ? (
            <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
              {problems.title}
            </p>
          ) : null}
        </>
      }
      after={
        <>
          <TextArea
            aria-label={FIND_TIME_FORM_WORDS.details}
            placeholder={FIND_TIME_FORM_WORDS.detailsPlaceholder}
            maxLength={FIND_TIME_NOTE_MAX_LENGTH}
            value={draft.note}
            onChange={(event) => update({ ...draft, note: event.target.value })}
          />
          {problems.note ? (
            <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
              {problems.note}
            </p>
          ) : null}
        </>
      }
    >
      <PropertyRow
        label={FIND_TIME_FORM_WORDS.times}
        stacked
        problem={problems.times}
      >
        <ol className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1.5 fr:p-0">
          {draft.times.map((row, index) => (
            <li key={row.key} className="fr:flex fr:flex-col fr:gap-1">
              <span className="fr:flex fr:items-center fr:gap-1.5">
                <DateField
                  label={FIND_TIME_FORM_WORDS.time(index + 1)}
                  value={row.date || null}
                  onChange={(date) =>
                    update({
                      ...draft,
                      times: draft.times.map((each) =>
                        each.key === row.key ? { ...each, date } : each,
                      ),
                    })
                  }
                />
                <TimeField
                  label={FIND_TIME_FORM_WORDS.time(index + 1)}
                  value={row.time || null}
                  onChange={(time) =>
                    update({
                      ...draft,
                      times: draft.times.map((each) =>
                        each.key === row.key ? { ...each, time } : each,
                      ),
                    })
                  }
                />
                {draft.times.length > FIND_TIME_OPTIONS_MIN ? (
                  <IconButton
                    track="find-time-pane: remove time"
                    size="small"
                    label={FIND_TIME_FORM_WORDS.removeTime(index + 1)}
                    onClick={() =>
                      update({
                        ...draft,
                        times: draft.times.filter(
                          (each) => each.key !== row.key,
                        ),
                      })
                    }
                  >
                    <S.close aria-hidden="true" />
                  </IconButton>
                ) : null}
              </span>
              {problems.time?.[index] ? (
                <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
                  {problems.time[index]}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
        {draft.times.length < FIND_TIME_OPTIONS_MAX ? (
          <LinkButton
            className="fr:self-start"
            onClick={() => update(addFindTimeRow(draft))}
          >
            {FIND_TIME_FORM_WORDS.addTime}
          </LinkButton>
        ) : (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {FIND_TIME_FORM_WORDS.atMost(FIND_TIME_OPTIONS_MAX)}
          </p>
        )}
      </PropertyRow>
      <PropertyRow label={FIND_TIME_FORM_WORDS.length}>
        <Picker<string>
          label={FIND_TIME_FORM_WORDS.length}
          value={String(draft.durationMinutes)}
          options={FIND_TIME_DURATION_CHOICES.map((choice) => ({
            value: String(choice.minutes),
            label: choice.label,
          }))}
          onChange={(minutes) =>
            update({ ...draft, durationMinutes: Number(minutes) })
          }
        />
      </PropertyRow>
      <PropertyRow label={FIND_TIME_FORM_WORDS.closes}>
        <Picker<FindTimeCloseChoice>
          label={FIND_TIME_FORM_WORDS.closes}
          value={draft.closes}
          options={FIND_TIME_CLOSE_CHOICES.map((choice) => ({
            value: choice.id,
            label: choice.label,
          }))}
          onChange={(closes) => update({ ...draft, closes })}
        />
      </PropertyRow>
    </FormPane>
  );
}
