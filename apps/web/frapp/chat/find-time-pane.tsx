"use client";

import {
  FIND_TIME_FORM_WORDS,
  type FindTimeFormDraft,
} from "@repo/chat-core/find-time-draft";
import {
  FIND_TIME_CLOSE_CHOICES,
  FIND_TIME_DURATION_CHOICES,
  FIND_TIME_NOTE_MAX_LENGTH,
  FIND_TIME_OPTIONS_MAX,
  FIND_TIME_TITLE_MAX_LENGTH,
  type FindTimeCloseChoice,
} from "@repo/chat-core/find-times";
import {
  type PostFindTime,
  useFindTimeForm,
} from "@repo/hooks/use-find-time-form";
import { FIND_TIME_ENDINGS } from "@repo/validation";
import { DateField } from "@repo/ui/web/date-field";
import { TextArea } from "@repo/ui/web/field";
import { FormPane, PropertyRow, useFocusFirst } from "../ui/form-pane";
import type { OwnPanePlace } from "../ui/pane-frame";
import { FormTitle } from "@repo/ui/web/form-title";
import { IconButton } from "@repo/ui/web/icon-button";
import { Picker } from "@repo/ui/web/picker";
import { LinkButton } from "@repo/ui/web/link-button";
import { TimeField } from "@repo/ui/web/time-field";
import { toast } from "@repo/ui/web/toast";
import { useUnsavedGuard } from "@repo/ui/web/unsaved-guard";

/**
 * Find a time (#6335, #9181): a few times to vote on, posted into the
 * conversation it was opened from, by the plus's own row or by New event's
 * "Find a time instead", which it then goes back to. Its fields and its post
 * are `useFindTimeForm`, the phone's too.
 */
export function FindTimePane({
  channelId,
  viewerId,
  post,
  onBackToEvent,
  onClose,
  back,
  place,
}: {
  channelId: string;
  viewerId: string | null;
  post: PostFindTime;
  /** Back to New event, where it was opened from there. */
  onBackToEvent?: () => void;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
  place?: OwnPanePlace;
}) {
  const {
    kept,
    draft,
    problems,
    unmet,
    change,
    setTime,
    addTime,
    removeTime,
    submit,
  } = useFindTimeForm({
    viewerId,
    channelId,
    post,
    onDone: onClose,
    onWarning: (line) =>
      toast({ line, track: "find-time-pane: result warning", lasting: true }),
  });
  const guard = useUnsavedGuard({ changed: kept.changed });
  const titleRef = useFocusFirst();

  return (
    <FormPane
      track="Find a time: send"
      heading={FIND_TIME_FORM_WORDS.title}
      actionLabel={FIND_TIME_FORM_WORDS.send}
      unmet={unmet}
      pending={kept.posting}
      onAction={submit}
      onClose={() => {
        kept.drop();
        onClose();
      }}
      back={back}
      place={place}
      restored={kept.restored}
      onDiscard={kept.discard}
      failure={kept.failure}
      guard={guard}
      title={
        <>
          {onBackToEvent ? (
            <div className="fr:flex fr:self-start">
              <LinkButton
                label={FIND_TIME_FORM_WORDS.backToEvent}
                size="meta"
                onClick={onBackToEvent}
              />
            </div>
          ) : null}
          <FormTitle
            ref={titleRef}
            value={draft.title}
            maxLength={FIND_TIME_TITLE_MAX_LENGTH}
            label={FIND_TIME_FORM_WORDS.name}
            onChange={(title) => change({ title })}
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
            onChange={(event) => change({ note: event.target.value })}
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
        <ol className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2.5 fr:p-0">
          {draft.times.map((row, index) => (
            <li key={row.key} className="fr:flex fr:flex-col fr:gap-1">
              {/* Small, so a day and its time share a line in the pane. With
                  an X, or in a narrower window, the time goes under its day. */}
              <span className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-1.5 fr:gap-y-1">
                <DateField
                  size="chip"
                  label={FIND_TIME_FORM_WORDS.time(index + 1)}
                  value={row.date || null}
                  onChange={(date) => setTime(row.key, { date })}
                />
                <span className="fr:flex fr:items-center fr:gap-1.5">
                  <TimeField
                    size="chip"
                    label={FIND_TIME_FORM_WORDS.time(index + 1)}
                    value={row.time || null}
                    onChange={(time) => setTime(row.key, { time })}
                  />
                  {removeTime ? (
                    <IconButton
                      symbol="close"
                      track="find-time-pane: remove time"
                      size="small"
                      label={FIND_TIME_FORM_WORDS.removeTime(index + 1)}
                      onClick={() => removeTime(row.key)}
                    />
                  ) : null}
                </span>
              </span>
              {problems.time?.[index] ? (
                <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
                  {problems.time[index]}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
        {addTime ? (
          <div className="fr:flex fr:self-start">
            <LinkButton
              label={FIND_TIME_FORM_WORDS.addTime}
              onClick={addTime}
            />
          </div>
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
          onChange={(minutes) => change({ durationMinutes: Number(minutes) })}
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
          onChange={(closes) => change({ closes })}
        />
      </PropertyRow>
      <PropertyRow label={FIND_TIME_FORM_WORDS.onEnd}>
        <Picker<FindTimeFormDraft["onEnd"]>
          label={FIND_TIME_FORM_WORDS.onEnd}
          value={draft.onEnd}
          options={FIND_TIME_ENDINGS.map((value) => ({
            value,
            label: FIND_TIME_FORM_WORDS.endings[value],
          }))}
          onChange={(onEnd) => change({ onEnd })}
        />
      </PropertyRow>
    </FormPane>
  );
}
