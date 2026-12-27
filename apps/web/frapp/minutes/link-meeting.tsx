"use client";

import { type ReactNode } from "react";
import {
  useLinkMinutes,
  type LinkMinutes,
  type LinkMinutesForm,
} from "@repo/hooks/link-minutes";
import type { MinutesEditor } from "@repo/hooks/minutes-editor";
import { NEW_MINUTES_WORDS } from "@repo/hooks/new-minutes";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";
import { MINUTES_LINK_COPY, TOAST_UNDO_WORD } from "@repo/validation";
import { WhoFinder } from "../calendar/who-finder";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { TextField } from "@repo/ui/web/field";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { MENU_SEPARATOR_CLASS } from "../ui/menu";
import { PickerPill } from "../ui/picker";
import { Popover } from "../ui/popover";
import { pressAttributes } from "@repo/ui/web/press-name";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { TimeField } from "../ui/time-field";
import { errorToast, toast } from "../ui/toast";

const C = MINUTES_LINK_COPY;

/**
 * Link a meeting (#8302), on the ticket of minutes with no meeting: its
 * button, its popover of meetings without minutes, and the popover's Add it to
 * the calendar step. What each does is `useLinkMinutes`
 * (`@repo/hooks/link-minutes`), which the phone's
 * `apps/mobile/frapp/minutes/link-meeting.tsx` draws too.
 */
export function LinkMeeting({
  meeting,
  editor,
  onUndone,
}: {
  meeting: MeetingMinutes;
  /** The editor holding these minutes; posted minutes on their page have none. */
  editor?: MinutesEditor;
  onUndone?: () => void;
}) {
  const link = useLinkMinutes({
    meeting,
    editor,
    onUndone,
    say: ({ line, track, undo, failed, again }) =>
      failed
        ? errorToast({ line, track, retry: again })
        : toast({
            line,
            track,
            action: undo
              ? {
                  label: TOAST_UNDO_WORD,
                  track: "link-minutes: undo",
                  onAction: undo,
                }
              : undefined,
          }),
  });
  return (
    <div className="fr:self-start">
      <Popover
        track="link-minutes: popover"
        open={link.open}
        onOpenChange={link.setOpen}
        label={link.step === "add" ? C.add : C.link}
        padded={false}
        trigger={<Button label={C.link} variant="accent" />}
      >
        {link.step === "add" ? (
          <AddStep form={link.form} linking={link.linking} back={link.toPick} />
        ) : (
          <PickStep link={link} />
        )}
      </Popover>
    </div>
  );
}

const HEADING_CLASS = "fr:m-0 fr:text-meta fr:text-text-muted";

function PickStep({ link }: { link: LinkMinutes }) {
  return (
    <div className="fr:flex fr:flex-col fr:p-1.5">
      <p className={cn(HEADING_CLASS, "fr:px-2.5 fr:pt-2 fr:pb-1.5")}>
        {C.link}
      </p>
      {link.failed ? (
        <ErrorCard
          title={NEW_MINUTES_WORDS.cantLoad}
          error={link.failed.error}
          retrying={link.failed.retrying}
          onRetry={link.failed.retry}
        />
      ) : link.rows === null ? (
        <Skeleton label={NEW_MINUTES_WORDS.loading}>
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
          <SkeletonRow lead="none" size="compact" />
        </Skeleton>
      ) : link.rows.length === 0 ? (
        <div className="fr:px-1.5">
          <EmptyLine line={C.none} flush />
        </div>
      ) : (
        <ul
          aria-label={C.link}
          className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:p-0"
        >
          {link.rows.map((row) => (
            <li key={row.eventId}>
              <PickLine
                track="link-minutes: meeting"
                symbol={<Symbol name="calendar" />}
                disabled={link.linking}
                onPress={() => link.pick(row)}
                title={row.name}
                detail={row.when}
              />
            </li>
          ))}
        </ul>
      )}
      {link.showOlder ? (
        // Under the names, past the symbols' column.
        <div className="fr:flex fr:my-1.5 fr:ml-10 fr:self-start">
          <LinkButton
            label={NEW_MINUTES_WORDS.showOlder}
            onClick={link.showOlder}
          />
        </div>
      ) : null}
      {link.toAdd ? (
        <>
          <div aria-hidden="true" className={MENU_SEPARATOR_CLASS} />
          <PickLine
            track="link-minutes: add"
            symbol={<Symbol name="plus" />}
            disabled={link.linking}
            onPress={link.toAdd}
            title={C.add}
          />
        </>
      ) : null}
    </div>
  );
}

function PickLine({
  symbol,
  title,
  detail,
  disabled,
  onPress,
  track,
}: {
  symbol: ReactNode;
  title: string;
  detail?: string;
  disabled: boolean;
  onPress: () => void;
  /** A meeting's name is never recorded, so the line is named by this. */
  track: string;
}) {
  return (
    <button
      {...pressAttributes(track)}
      type="button"
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (!disabled) onPress();
      }}
      className={cn(
        "fr:flex fr:min-h-menu-row fr:w-full fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-tile fr:border-0 fr:bg-transparent fr:px-2.5 fr:py-1.5 fr:text-left fr:text-text fr:hover:bg-fill-hover fr:active:bg-fill-active fr:aria-disabled:cursor-default fr:aria-disabled:opacity-disabled",
        FOCUS_CLASS,
      )}
    >
      <span className="fr:grid fr:size-icon fr:shrink-0 fr:place-items-center fr:text-text-muted fr:[&>svg]:size-icon">
        {symbol}
      </span>
      <span className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
        <span className="fr:truncate fr:text-label fr:font-medium">
          {title}
        </span>
        {detail ? (
          <span className="fr:truncate fr:text-meta fr:text-text-muted">
            {detail}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function AddStep({
  form,
  linking,
  back,
}: {
  form: LinkMinutesForm;
  linking: boolean;
  back: () => void;
}) {
  const { draft } = form;
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-2.5 fr:p-3"
      onSubmit={(event) => {
        event.preventDefault();
        // The finder's search submits through React's tree, not the page's.
        if (event.target === event.currentTarget) form.submit();
      }}
    >
      <div className="fr:flex fr:items-center fr:gap-1.5">
        <button
          {...pressAttributes("link-minutes: back")}
          type="button"
          aria-label={C.back}
          onClick={back}
          className={cn(
            "fr:grid fr:size-chip fr:cursor-pointer fr:place-items-center fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0 fr:text-text-muted fr:hover:bg-fill-hover fr:[&>svg]:size-icon",
            FOCUS_CLASS,
          )}
        >
          <Symbol name="back" />
        </button>
        <p className={HEADING_CLASS}>{C.add}</p>
      </div>
      <AddRow label={C.name}>
        <TextField
          size="base"
          autoFocus
          aria-label={C.name}
          placeholder={C.namePlaceholder}
          value={draft.name}
          onChange={(event) => form.setName(event.target.value)}
        />
      </AddRow>
      <AddRow label={C.day}>
        <DateField label={C.day} value={draft.date} onChange={form.setDate} />
      </AddRow>
      <AddRow label={C.time}>
        <TimeField
          label={C.starts}
          value={draft.startTime}
          onChange={form.setStart}
        />
        <span className="fr:text-meta fr:text-text-muted">{C.to}</span>
        <TimeField
          label={C.ends}
          value={draft.endTime}
          anchor={draft.startTime}
          onChange={form.setEnd}
        />
      </AddRow>
      <AddRow label={C.invited}>
        <WhoFinder
          align="start"
          label={C.invited}
          choices={form.choices}
          loading={form.choicesLoading}
          picked={form.invites}
          onToggle={form.toggleRole}
          everyone={form.everyone}
          trigger={
            <PickerPill
              label={C.invited}
              shown={form.invitedLine}
              aria-haspopup="dialog"
            />
          }
        />
      </AddRow>
      <div className="fr:self-end">
        <Button
          label={C.addAndLink}
          type="submit"
          variant="main"
          size="small"

          unmet={form.unmet}
          pending={linking}
        />
      </div>
    </form>
  );
}

/** The row's name in its own column, its controls lined up beside it. */
function AddRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fr:flex fr:items-center fr:gap-3">
      <span className="fr:w-16 fr:shrink-0 fr:text-label fr:text-text-muted">
        {label}
      </span>
      <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-wrap fr:items-center fr:gap-1.5">
        {children}
      </div>
    </div>
  );
}
