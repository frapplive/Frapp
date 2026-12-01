"use client";

import { NowCard } from "@/components/events/now-card";
import {
  Fragment,
  useCallback,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { describeLoadFailure } from "@repo/hooks/error-copy";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/lib/hooks/use-toast";
import { ActivityEditor } from "./activity-editor";
import {
  ErrorState,
  OfflineState,
  anyReadUncached,
} from "@/components/shared/async-states";
import { InlineNote, InlineNoteAction } from "@/components/shared/inline-note";
import {
  meterFillClassName,
  meterTrackOnPageClassName,
} from "@/components/shared/meter";
import {
  useSubscriptionGate,
  type SubscriptionGate,
} from "@/components/shared/subscription-gate";
import { PageActions, PageViews } from "@/components/layout/page-actions";
import { useShellCached } from "@/lib/shell-cache/shell-cache-sync";
import { ViewLabels } from "@/components/shared/view-labels";
import { TasksBoard } from "@/components/tasks/tasks-board";
import { SectionLabel } from "@/components/shared/section-label";
import { denseListClassName } from "@/components/shared/table-controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FOCUS_RING } from "@/components/ui/focus";
import { useFrappUser } from "@/lib/auth/use-frapp-user";
import { useNetwork } from "@/lib/providers/network-provider";
import { chatDeepLink } from "@/lib/chat/chat-links";
import {
  ACTIVITY_VIEW_PARAM,
  EVERYONES_VIEW,
  TASKS_GROUP_PARAM,
  TASKS_TASK_PARAM,
  tasksGroupLink,
  tasksTaskLink,
} from "@/lib/tasks/task-links";
import { cn } from "@/lib/utils";
import {
  can,
  type ActivityCardKey,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import {
  useAddressParams,
  useDeadAddressParam,
} from "@/lib/address/use-address-params";
import { replaceAddress } from "@/lib/address/address";
import { useChapterModuleGate } from "@/lib/hooks/use-chapter-module-gate";
import { ActivityPanel } from "./activity-panel";
import {
  ActivityReminderRow,
  useActivityReminderActions,
  type ActivityReminderActions,
} from "./activity-reminder-row";
import { ActivityRowActionButton } from "./activity-row-action";
import {
  useActivityMinutesActions,
  type ActivityMinutesActions,
  type MinutesToWriteRow,
} from "./activity-minutes-actions";
import { meetingHref } from "@/components/meetings/meeting-copy";
import { activityRowActionGate } from "./activity-row-action-gate";
import {
  ActivityAsk,
  ActivityFaceStack,
  ActivityFaces,
  ActivityRowDetail,
  ActivityRowLead,
  ActivityUnreadDot,
} from "./activity-row-lead";
import { ReviewCard } from "./review-card";
import {
  useActivitySnoozeActions,
  type ActivitySnoozeActions,
} from "./activity-snooze-menu";
import { RowMenu } from "@/components/shared/row-menu";
import { WeekRing } from "./week-ring";
import {
  ACTIVITY_ARCHIVE_EMPTY,
  ACTIVITY_ARCHIVE_SECTION_NAMES,
  ACTIVITY_SHOW_EVERYTHING,
  ACTIVITY_TO_DO_EMPTY,
  activityAgenda,
  activityArchiveGroups,
  activityAwake,
  activityCouldNotLoad,
  activityNarrowedNote,
  activityBadgeIsAsk,
  activityGroups,
  activityShowAllLabel,
  activityReview,
  activityRunningCount,
  activityReviewQueue,
  activitySnoozedRows,
  activityWeekSummary,
  findActivityExtensionRow,
  findActivityTaskRow,
  activityRowAction,
  activityArchiveKeys,
  activityKeys,
  activityStandingKeys,
  useActiveChapterId,
  useActivity,
  useEventsOnNow,
  nowCardEventIds,
  withoutEvents,
  useActivityArchive,
  useActivityUnread,
  useActivitySnoozeWake,
  useActivityFaces,
  useNowDate,
  useMyPermissions,
  activityCardRole,
  arrangeActivityCards,
  sameActivityArrangement,
  useActivityLayout,
  useResetActivityLayout,
  useSaveActivityLayout,
  type Activity,
  type ActivityCardArrangement,
  type ActivityAgendaDay,
  type ActivityArchiveGroup,
  type ActivityAgendaFilter,
  type ActivityGroup,
  type ActivityPart,
  type ActivityRow,
  type ActivityRowProgress,
  useEveryoneOffered,
} from "@repo/hooks";
import {
  ActivityArchiveSkeleton,
  ActivityPageSkeleton,
} from "./activity-skeleton";

/**
 * The row's lead (the face of who it's from, its kind's glyph, or an event's
 * date: `ActivityRowLead`), its two lines, and
 * its badge, shared by the button and the link form. A badge that asks the
 * member to act draws as the action (`ActivityAsk`); any other is a status.
 */
function RowContent({
  row,
  askOnRow = false,
}: {
  row: ActivityRow;
  /** The ask is a button beside the row (`ActivityRowActionButton`). */
  askOnRow?: boolean;
}) {
  return (
    <>
      <ActivityUnreadDot unread={row.unread} />
      <ActivityRowLead row={row} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">
          {row.title}
        </span>
        <ActivityRowDetail row={row} />
        {row.progress ? (
          <RowProgress
            progress={row.progress}
            faces={
              row.kind === "task-group"
                ? { ids: row.faceIds, total: row.group.total }
                : null
            }
          />
        ) : null}
      </span>
      {row.badge ? (
        askOnRow ? (
          // Holds the ask's place, so the button laid over it lines up with
          // every other row's badge and the chevron stays in its column.
          <span aria-hidden="true" className="invisible">
            <ActivityAsk label={row.badge.label} />
          </span>
        ) : activityBadgeIsAsk(row) ? (
          <ActivityAsk label={row.badge.label} />
        ) : (
          <Badge variant={row.badge.variant} className="shrink-0">
            {row.badge.label}
          </Badge>
        )
      ) : null}
      <ChevronRight
        className="h-4 w-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
    </>
  );
}

/**
 * How far along a Waiting on others row is (#4792), as the phone draws it: a
 * thin bar and "41 of 60" under the detail, on the week card's line recipe.
 * Google Forms' response count and GitHub's "2 of 3 approvals" are the
 * comparables. The groove is the meter's on-page track
 * (`meterTrackOnPageClassName`), since the row sits on the page. The bar is
 * decoration; the text says the count, whole for a screen reader. A task
 * for everyone leads it with the faces of whom it went to (#5538), as the
 * phone's row does.
 */
function RowProgress({
  progress,
  faces = null,
}: {
  progress: ActivityRowProgress;
  faces?: { ids: string[]; total: number } | null;
}) {
  const share = Math.min(1, progress.done / progress.total);
  return (
    <span className="mt-1 flex items-center gap-2">
      {faces ? <ActivityFaceStack ids={faces.ids} total={faces.total} /> : null}
      <span
        aria-hidden="true"
        className={cn(meterTrackOnPageClassName, "w-40 min-w-0 shrink")}
      >
        <span
          className={cn(
            "block",
            meterFillClassName,
            share === 1 && "bg-success",
          )}
          style={{ width: `${Math.round(share * 100)}%` }}
        />
      </span>
      {/* A fixed column, as the week card's counts, so every bar ends on one edge. */}
      <span className="min-w-14 shrink-0 text-right text-xs font-semibold tabular-nums text-muted-foreground">
        <span aria-hidden="true">{progress.label}</span>
        <span className="sr-only">{progress.spoken}</span>
      </span>
    </span>
  );
}

/** A row is one hit target: the whole line opens the record. */
const ROW_CLASS = cn(
  "flex min-h-14 w-full items-center gap-3 rounded-md px-2 py-2 text-left",
  "transition-colors hover:bg-surface-1",
  FOCUS_RING,
);

/**
 * A row drawn on a card (the week card's next thing, the To review card's
 * queue): it lightens under the pointer as the card's own controls do. The
 * page's hover is a step up from the page, which is below a card's fill.
 */
const ROW_ON_CARD_CLASS = cn(ROW_CLASS, "hover:bg-card-hover");

/** What a row needs to act on its ask in place (#4402). */
interface RowActions {
  /** `null` when the chapter's plan refuses the writes: rows open their panel. */
  gate: SubscriptionGate | null;
  /** Records the read and re-reads; resolves when the read settles. */
  onActed: (row: ActivityRow) => Promise<unknown>;
}

/**
 * A row that opens its record in the panel. One whose ask is a single press
 * (Confirm, Approve; `activityRowAction`) carries it as a button
 * where the ask was drawn, so the common case takes one click and the rest
 * of the row still opens the panel, as GitHub's notification rows carry
 * their quick actions.
 */
function PanelRow({
  row,
  rowActions,
  onOpen,
  className,
  snooze,
}: {
  row: ActivityRow;
  rowActions: RowActions;
  onOpen: (row: ActivityRow) => void;
  className: string;
  snooze: ActivitySnoozeActions;
}) {
  const action = rowActions.gate ? activityRowAction(row) : null;
  const entries = snooze.entriesFor(row);
  if (entries.length === 0) {
    return (
      <li>
        <PanelRowBody
          row={row}
          action={action}
          rowActions={rowActions}
          onOpen={onOpen}
          className={className}
        />
      </li>
    );
  }
  return (
    <RowMenu entries={entries} label={`More for ${row.title}`}>
      {(menuButton) => (
        <li className="group flex items-center gap-1">
          <PanelRowBody
            row={row}
            action={action}
            rowActions={rowActions}
            onOpen={onOpen}
            className={className}
          />
          {menuButton}
        </li>
      )}
    </RowMenu>
  );
}

/** The row's button and the ask laid over it, measured from its own edge. */
function PanelRowBody({
  row,
  action,
  rowActions,
  onOpen,
  className,
}: {
  row: ActivityRow;
  action: ReturnType<typeof activityRowAction>;
  rowActions: RowActions;
  onOpen: (row: ActivityRow) => void;
  className: string;
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <button type="button" className={className} onClick={() => onOpen(row)}>
        <RowContent row={row} askOnRow={action !== null} />
      </button>
      {action && rowActions.gate ? (
        // Laid over the place the row keeps for its ask (a sibling, not
        // nested: a button can't hold a button), right of it only the
        // row's chevron: its 8px padding, 12px gap and 16px glyph.
        // The wrapper lets a click through, so a disabled button (offline)
        // leaves the row under it opening the panel, as the ask did.
        <span className="pointer-events-none absolute right-9 top-1/2 z-10 -translate-y-1/2">
          <ActivityRowActionButton
            row={row}
            action={action}
            gate={rowActions.gate}
            onActed={rowActions.onActed}
          />
        </span>
      ) : null}
    </div>
  );
}

/**
 * A sign-up sheet, headcount or form the member hasn't answered (#3926 step
 * 4). It is answered on the card itself, so the row goes to the message in
 * chat rather than a panel, as a link row goes to its link; opening it reads
 * it.
 */
function CardRow({
  row,
  onOpen,
  className,
  entries,
}: {
  row: Extract<ActivityRow, { kind: "card" }>;
  onOpen: (row: ActivityRow) => void;
  className: string;
  /** The row's menu: snooze, or on a snoozed row, Unsnooze. */
  entries: RowMenuEntries;
}) {
  return (
    <RowMenu entries={entries} label={`More for ${row.title}`}>
      {(menuButton) => (
        <li className="group flex items-center gap-1">
          <Link
            href={chatDeepLink({
              channelId: row.card.channel_id,
              messageId: row.card.message_id,
            })}
            className={cn(className, "min-w-0 flex-1")}
            onClick={() => onOpen(row)}
          >
            <RowContent row={row} />
          </Link>
          {menuButton}
        </li>
      )}
    </RowMenu>
  );
}

type RowMenuEntries = Parameters<typeof RowMenu>[0]["entries"];

/**
 * A task for everyone the member assigned, as one row (#5538): it opens the
 * group in the task panel (`tasksGroupLink`, `?group=`, which the board's
 * Mine part reads), the one panel on web that shows a group, rather than
 * Activity's panel, which draws one task as chat's card and would show one
 * member's copy as if it were the group. What the member made has no dot and
 * no menu.
 */
function TaskGroupRow({
  row,
  className,
}: {
  row: Extract<ActivityRow, { kind: "task-group" }>;
  className: string;
}) {
  return (
    <li>
      <Link href={tasksGroupLink(row.group.id)} className={className}>
        <RowContent row={row} />
      </Link>
    </li>
  );
}

/**
 * A meeting to write minutes for (#5949), where the Meetings list page's
 * Write minutes row was: the row opens the event, Write minutes on it starts
 * the minutes and opens them, and its menu offers No minutes for this
 * meeting (`useActivityMinutesActions`).
 */
function MinutesToWriteListRow({
  row,
  className,
  actions,
}: {
  row: MinutesToWriteRow;
  className: string;
  actions: ActivityMinutesActions;
}) {
  const starting = actions.startingId === row.meeting.event_id;
  return (
    <RowMenu entries={actions.entriesFor(row)} label={`More for ${row.title}`}>
      {(menuButton) => (
        <li className="group flex items-center gap-1">
          <div className="relative min-w-0 flex-1">
            <Link
              href={`/events?event=${row.meeting.event_id}`}
              className={className}
            >
              <RowContent row={row} askOnRow />
            </Link>
            {/* Laid over the place the row keeps for its ask, as a Confirm
                is (`PanelRowBody`). */}
            <span className="pointer-events-none absolute right-9 top-1/2 z-10 -translate-y-1/2">
              <Button
                type="button"
                variant="tinted"
                size="sm"
                className="pointer-events-auto h-7 shrink-0 px-2.5 text-caption"
                disabled={actions.startingId !== null}
                aria-busy={starting || undefined}
                aria-label={`${row.badge?.label ?? ""}: ${row.title}`}
                onClick={() => actions.write(row)}
              >
                {row.badge?.label}
              </Button>
            </span>
          </div>
          {menuButton}
        </li>
      )}
    </RowMenu>
  );
}

/**
 * The member's own minutes, or the notes they take on another officer's
 * (#5949): the row opens them, as the Meetings list page's rows did. Nothing
 * to act on beside opening, so no menu.
 */
function MinutesLinkRow({
  row,
  className,
}: {
  row: Extract<ActivityRow, { kind: "minutes-draft" | "minutes-notes" }>;
  className: string;
}) {
  const href =
    row.kind === "minutes-draft"
      ? meetingHref(row.draft.meeting_id)
      : `${meetingHref(row.notes.meeting_id)}/notes`;
  return (
    <li>
      <Link href={href} className={className}>
        <RowContent row={row} />
      </Link>
    </li>
  );
}

/** What every list on the page needs to draw one of its rows. */
interface RowKit {
  snooze: ActivitySnoozeActions;
  reminderActions: ActivityReminderActions;
  minutes: ActivityMinutesActions;
  rowActions: RowActions;
  onOpen: (row: ActivityRow) => void;
}

/**
 * A row as its kind draws it: a card or a reminder that opens in chat, or a
 * panel. Sign-up links are the channel's since #5779
 * (`components/chat/channel-links-panel.tsx`), so none reach this page.
 */
function Row({
  row,
  kit,
  onCard = false,
}: {
  row: ActivityRow;
  kit: RowKit;
  /** Drawn on a card rather than on the page (`ROW_ON_CARD_CLASS`). */
  onCard?: boolean;
}) {
  const className = onCard ? ROW_ON_CARD_CLASS : ROW_CLASS;
  return row.kind === "link" ? null : row.kind === "card" ? (
    <CardRow
      row={row}
      onOpen={kit.onOpen}
      className={className}
      entries={kit.snooze.entriesFor(row)}
    />
  ) : row.kind === "reminder" ? (
    <ActivityReminderRow
      row={row}
      rowClassName={className}
      actions={kit.reminderActions}
    />
  ) : row.kind === "task-group" ? (
    <TaskGroupRow row={row} className={className} />
  ) : row.kind === "minutes-to-write" ? (
    <MinutesToWriteListRow
      row={row}
      className={className}
      actions={kit.minutes}
    />
  ) : row.kind === "minutes-draft" || row.kind === "minutes-notes" ? (
    <MinutesLinkRow row={row} className={className} />
  ) : (
    <PanelRow
      row={row}
      rowActions={kit.rowActions}
      onOpen={kit.onOpen}
      className={className}
      snooze={kit.snooze}
    />
  );
}

/** "Couldn't load tasks and polls. Try again in a moment." */
function CouldNotLoad({
  sections,
}: {
  sections: ActivityGroup["unavailable"];
}) {
  // A section the read could not load is said, never shown as empty:
  // "nothing to do" must not be a failed read.
  return (
    <InlineNote className="text-warning">
      {activityCouldNotLoad(sections)} Try again in a moment.
    </InlineNote>
  );
}

/**
 * "To do": the member's own list by day (#4766), as Things' Today and
 * Todoist's Upcoming draw one, reminders included (#5779). Overdue leads in
 * the warning hue, then what is open for check-in now, then each day. What
 * waits on the member's review is never here (Running). The Calendar is one
 * press away in its header, where the phone's Calendar card was (#5779).
 */
function ToDoSection({
  days,
  unavailable,
  filter,
  onShowAll,
  kit,
}: {
  days: ActivityAgendaDay[];
  unavailable: ActivityGroup["unavailable"];
  filter: ActivityAgendaFilter;
  onShowAll: () => void;
  kit: RowKit;
}) {
  const count = days.reduce((sum, day) => sum + day.rows.length, 0);
  return (
    <section aria-labelledby="activity-to-do" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <SectionLabel id="activity-to-do" count={count || null}>
          To do
        </SectionLabel>
        <Link
          href="/events"
          className={cn(
            "inline-flex shrink-0 items-center gap-0.5 rounded-sm text-caption font-semibold text-accent-text hover:underline",
            FOCUS_RING,
          )}
        >
          Calendar
          <ChevronRight aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
      {filter !== "all" ? (
        <InlineNote>
          {activityNarrowedNote(filter, count, unavailable.length > 0)}{" "}
          <InlineNoteAction onClick={onShowAll}>
            {ACTIVITY_SHOW_EVERYTHING}
          </InlineNoteAction>
        </InlineNote>
      ) : null}
      {unavailable.length > 0 ? <CouldNotLoad sections={unavailable} /> : null}
      {count === 0 && filter === "all" && unavailable.length === 0 ? (
        <InlineNote>{ACTIVITY_TO_DO_EMPTY}</InlineNote>
      ) : null}
      {days.map((day) => (
        <DaySection key={day.id} day={day} kit={kit} />
      ))}
    </section>
  );
}

/** A day's heading tone: Overdue warns, Now is the accent, a day is plain. */
const DAY_TONE: Record<ActivityAgendaDay["tone"], string> = {
  warning: "text-warning",
  accent: "text-accent-text",
  // A day is the content's own label, in the foreground tone, as the
  // Events page's day headings are.
  plain: "text-foreground",
};

/**
 * One day of the To do list: its heading and count, its first few rows, and
 * "Show N more" for the rest, so the president's Saturday doesn't bury
 * Sunday. Overdue and Now are never cut (`day.limit` is `null`).
 */
function DaySection({ day, kit }: { day: ActivityAgendaDay; kit: RowKit }) {
  const [expanded, setExpanded] = useState(false);
  const cappable = day.limit !== null && day.rows.length > day.limit;
  const rows =
    cappable && !expanded
      ? day.rows.slice(0, day.limit ?? undefined)
      : day.rows;
  const labelId = `activity-day-${day.id.replace(":", "-")}`;
  return (
    <div
      className="space-y-1"
      role="group"
      aria-labelledby={labelId}
      data-testid={labelId}
    >
      {/* The count beside the heading, not in it: the heading names the
          group, and "Tomorrow5" is not a name. */}
      <div className="flex items-baseline gap-2 px-2">
        <h3
          id={labelId}
          className={cn("text-caption font-semibold", DAY_TONE[day.tone])}
        >
          {day.label}
        </h3>
        <span className="text-caption text-muted tabular-nums">
          {day.rows.length}
        </span>
      </div>
      <ul className={denseListClassName}>
        {rows.map((row) => (
          <Row key={row.key} row={row} kit={kit} />
        ))}
      </ul>
      {cappable ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="px-2"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded
            ? "Show fewer"
            : `Show ${day.rows.length - rows.length} more`}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Running (#5779): what the member is waiting on others for, To review and
 * Waiting on others in one section. "3 to approve" leads for an officer
 * (`ReviewCard`), then the tasks they assigned with how many are done, the
 * events they made with who checked in, and the polls they posted, a few of
 * each. The page leaves it out when it has nothing, so there is no empty
 * heading.
 */
function RunningSection({
  review,
  count,
  group,
  kit,
}: {
  /** The approve row, or `null` when nothing waits for the member's OK. */
  review: ReactNode | null;
  /** `activityRunningCount`: "28", or "28+" past the read's cap. */
  count: string | null;
  group: ActivityGroup | null;
  kit: RowKit;
}) {
  return (
    <section aria-labelledby="activity-running" className="space-y-3">
      <SectionLabel id="activity-running" count={count}>
        Running
      </SectionLabel>
      {review}
      {group && group.unavailable.length > 0 ? (
        <CouldNotLoad sections={group.unavailable} />
      ) : null}
      {group?.parts.map((part) => (
        <GroupPart key={part.id} groupId={group.id} part={part} kit={kit} />
      ))}
    </section>
  );
}

/**
 * The Archive (#5127, `spec/behavior/activity.md` § Archive): what the
 * member has finished, apart from the page, which lists only what is still
 * live. Laid out as the page lays out its groups (Events, Tasks, Polls), each
 * row opening the same panel it opens on the page. Its own read, made only
 * while it is open. Google Classroom keeps finished work under its To-do's
 * Done tab and Gmail keeps archived mail out of the inbox, one press away,
 * the same way.
 */
function ArchiveView({
  viewerId,
  now,
  onBack,
  onOpen,
}: {
  viewerId: string | null;
  now: Date;
  onBack: () => void;
  onOpen: (row: ActivityRow) => void;
}) {
  const archive = useActivityArchive();
  const groups = useMemo(
    () =>
      archive.data ? activityArchiveGroups(archive.data, viewerId, now) : null,
    [archive.data, viewerId, now],
  );
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Button
          type="button"
          variant="link"
          size="sm"
          className="gap-1 px-0"
          onClick={onBack}
          autoFocus
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Activity
        </Button>
        <h2 className="text-title font-semibold">Archive</h2>
        <p className="text-caption text-muted-foreground">
          Events, tasks and polls that are over.
        </p>
      </div>
      {archive.isPending ? (
        <ActivityArchiveSkeleton />
      ) : archive.isError && !archive.data ? (
        <ErrorState
          title="Couldn't load your archive"
          description={describeLoadFailure(archive.error)}
          onRetry={() => void archive.refetch()}
        />
      ) : groups && groups.length === 0 ? (
        <p className="px-2 text-body text-muted-foreground">
          {ACTIVITY_ARCHIVE_EMPTY}
        </p>
      ) : (
        groups?.map((group) => (
          <ArchiveSection key={group.id} group={group} onOpen={onOpen} />
        ))
      )}
    </div>
  );
}

function ArchiveSection({
  group,
  onOpen,
}: {
  group: ActivityArchiveGroup;
  onOpen: (row: ActivityRow) => void;
}) {
  const labelId = `activity-archive-${group.id}`;
  return (
    <section aria-labelledby={labelId} className="space-y-3">
      <SectionLabel id={labelId} count={group.rows.length || null}>
        {group.label}
      </SectionLabel>
      {group.unavailable ? (
        <InlineNote className="text-warning">
          Couldn&apos;t load {ACTIVITY_ARCHIVE_SECTION_NAMES[group.id]}. Try
          again in a moment.
        </InlineNote>
      ) : null}
      {group.rows.length > 0 ? (
        <ul className={denseListClassName}>
          {group.rows.map((row) => (
            <li key={row.key}>
              <button
                type="button"
                className={ROW_CLASS}
                onClick={() => onOpen(row)}
              >
                <RowContent row={row} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/**
 * One run of a group's rows (#4173): one kind under Waiting on others, or
 * the whole group. A long part draws its first few rows and a "Show all" for
 * the rest, so one busy kind doesn't bury the page.
 */
function GroupPart({
  groupId,
  part,
  kit,
}: {
  groupId: ActivityGroup["id"];
  part: ActivityPart;
  kit: RowKit;
}) {
  const [expanded, setExpanded] = useState(false);
  const capped =
    !expanded && part.limit !== null && part.rows.length > part.limit;
  const rows = capped ? part.rows.slice(0, part.limit ?? undefined) : part.rows;
  const labelId = `activity-${groupId}-${part.id}`;
  return (
    <div
      className="space-y-1"
      role={part.label ? "group" : undefined}
      aria-labelledby={part.label ? labelId : undefined}
    >
      {part.label ? (
        <div className="flex items-baseline gap-2 px-2">
          <h3
            id={labelId}
            className="text-caption font-semibold text-muted-foreground"
          >
            {part.label}
          </h3>
          <span className="text-caption text-muted tabular-nums">
            {part.count}
          </span>
        </div>
      ) : null}
      <ul className={denseListClassName}>
        {rows.map((row) => (
          <Row key={row.key} row={row} kit={kit} />
        ))}
      </ul>
      {part.limit !== null && part.rows.length > part.limit ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="px-2"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? "Show fewer" : activityShowAllLabel(part)}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Snoozed (#4982, `spec/behavior/activity.md` § Snooze): the rows the member
 * put off, soonest back first, each saying when. Closed until pressed, as
 * Gmail keeps Snoozed in its own folder and Slack's Later keeps reminders
 * apart, so a snoozed thing is out of sight but one press from found. Each
 * row still opens its record, and its menu brings it back now.
 */
function SnoozedSection({ rows, kit }: { rows: ActivityRow[]; kit: RowKit }) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-label="Snoozed" className="space-y-1">
      <Button
        type="button"
        variant="link"
        size="sm"
        className="px-2"
        aria-expanded={open}
        aria-controls={open ? "activity-snoozed" : undefined}
        onClick={() => setOpen((shown) => !shown)}
      >
        {open ? "Hide snoozed" : `Snoozed (${rows.length})`}
      </Button>
      {open ? (
        <ul id="activity-snoozed" className={denseListClassName}>
          {rows.map((row) =>
            row.kind === "card" ? (
              <CardRow
                key={row.key}
                row={row}
                onOpen={kit.onOpen}
                className={ROW_CLASS}
                entries={[kit.snooze.wakeEntry(row)]}
              />
            ) : (
              <RowMenu
                key={row.key}
                entries={[kit.snooze.wakeEntry(row)]}
                label={`More for ${row.title}`}
              >
                {(menuButton) => (
                  <li className="group flex items-center gap-1">
                    <PanelRowBody
                      row={row}
                      action={null}
                      rowActions={kit.rowActions}
                      onOpen={kit.onOpen}
                      className={ROW_CLASS}
                    />
                    {menuButton}
                  </li>
                )}
              </RowMenu>
            ),
          )}
        </ul>
      ) : null}
    </section>
  );
}

/**
 * Reads `?review=<taskId>` (a "submitted a task" notification, `deepLinkFor`
 * in the bell) and hands it to the page once per link; the page then puts
 * the row's `item=` in its place (§ Addresses, #6044), so a refresh reopens
 * the row, not the review link. Clicking the same link again later opens it
 * again.
 */
function ReviewParam({
  open,
}: {
  open: (taskId: string, view: "review" | "extension") => Promise<void>;
}) {
  const searchParams = useSearchParams();
  // `?extension=<taskId>`: "asks for more time" (#6096), read the same way.
  const extensionId = searchParams.get("extension");
  const view = extensionId ? "extension" : "review";
  const taskId = extensionId ?? searchParams.get("review");
  const handled = useRef<string | null>(null);
  // The page hands a new `open` each render; the link is acted on once.
  const latestOpen = useRef(open);
  useEffect(() => {
    latestOpen.current = open;
  });
  useEffect(() => {
    if (!taskId) {
      handled.current = null;
      return;
    }
    if (handled.current === `${view}:${taskId}`) return;
    handled.current = `${view}:${taskId}`;
    void latestOpen.current(taskId, view);
  }, [taskId, view]);
  return null;
}

/**
 * Hears `?view=everyone` (`everyonesTasksLink`: the Tasks page's old links
 * and its redirect, #5948) and a task link arriving, so the page can leave
 * the editor or the Archive for them. The view itself is the address
 * (`ActivityPage`, #6044).
 */
function ViewParam({
  onEveryone,
  onTaskLink,
}: {
  onEveryone: () => void;
  /** A `?task=` or `?group=` link arrived: its panel is opened on the page. */
  onTaskLink: () => void;
}) {
  const searchParams = useSearchParams();
  const asked = searchParams.get(ACTIVITY_VIEW_PARAM) === EVERYONES_VIEW;
  const taskLink =
    searchParams.get(TASKS_TASK_PARAM) ?? searchParams.get(TASKS_GROUP_PARAM);
  const latest = useRef({ onEveryone, onTaskLink });
  useEffect(() => {
    latest.current = { onEveryone, onTaskLink };
  });
  useEffect(() => {
    if (taskLink) latest.current.onTaskLink();
  }, [taskLink]);
  useEffect(() => {
    if (asked) latest.current.onEveryone();
  }, [asked]);
  return null;
}

/** Activity's two views (#5948): the member's own, and the chapter's tasks. */
type ActivityView = "mine" | "everyone";

const ACTIVITY_VIEWS = [
  { value: "mine", label: "Mine" },
  { value: "everyone", label: "Everyone's" },
] as const satisfies readonly { value: ActivityView; label: string }[];

/**
 * `/activity`: the member's week, what they still have to do, and what waits
 * on others (#3897, `spec/behavior/activity.md`). An inbox beside chat, not a
 * home.
 *
 * Cut to four parts on 2026-11-20 (#5779, Paul's direction A, "one home per
 * question": Activity answers "what do I owe"), the phone's Activity tab on
 * web, from the same model. Top to bottom:
 *
 * 1. Now (`NowCard`, #5777): the event on right now, while one is.
 * 2. To do: the member's own events, tasks, polls, sign-ups and reminders by
 *    day (`activityAgenda`), three to a day before "Show more", with the
 *    Calendar one press away in its header.
 * 3. Running: "3 to approve" for an officer (`ReviewCard`), then the tasks
 *    they assigned, the events they made and the polls they posted.
 *
 * The week is a small ring in the page header (`WeekRing`) beside Edit
 * Activity; its lines narrow To do to one kind. Last week and This semester
 * moved to the profile, beside Points, and Links to the channel they were
 * posted in. The web has no Frapp card yet (#5520 step 5): its place in the
 * order draws nothing.
 *
 * The page is usually a pane beside chat about a phone wide, and the whole
 * window when chat is closed, so it lays out by its own width (`@container`),
 * never the window's. It is drawn and checked for four people
 * (`principles.md` § Three people): a member with nothing due, an average
 * member, a committee chair and the president. The headline, the count
 * tiles, the filter chips (and the chip remembered per browser) and the Now
 * and Later split are gone.
 *
 * Mine and Everyone's (#5948, step 4 of #5943; Paul's pick of 2026-11-24,
 * "two homes": Activity is yours, the Calendar is the chapter's). The Tasks
 * page folded in here: `/tasks` redirects to this page. Mine is the page
 * above, plus New task, its add line and Up for grabs (`TasksBoard`'s `mine`
 * part, which also opens the task panel for `?task=` and `?group=` links).
 * Everyone's is the chapter's task board (`TasksBoard`'s `everyone` part):
 * by status or by person, a list or a grid, its filters in the one Filter
 * button, and the suggestions from minutes. It is offered beside the title as
 * plain words (`ViewLabels`, #5947) to a `tasks:manage` holder and to a
 * member who follows tasks (`everyoneOffered`); anyone else sees no labels.
 *
 * A row opens the record in a panel drawn with chat's own card, where the
 * member acts on it; a sign-up or form opens its message in chat. When the read refreshes after
 * an action, the panel shows the fresh row; a row that has left the list (a
 * vote cast, a completion confirmed) stays open as it was, so the member
 * sees the result of what they just did rather than having the panel vanish
 * under them.
 */
export function ActivityPage() {
  // The view and the open row are read from the address, and
  // `useSearchParams` needs a boundary of its own.
  return (
    <Suspense fallback={null}>
      <AddressedActivityPage />
    </Suspense>
  );
}

const A = WEB_ADDRESS_PARAMS.activity;
// The task panel's own parameters are listed so a view switch can close it.
const ACTIVITY_ADDRESS = [A.view, A.item, A.task, A.group, A.posting] as const;
/** `view=archive`: the Archive in place of the page (#5127). */
const ARCHIVE_VIEW = "archive";

/**
 * Inert while a kept copy is drawn: the week ring counts polls and cards the
 * kept lists left out, so a line can't narrow to them (#6131). A layout-free
 * wrapper, and none at all once settled, so the ring sits in the header row
 * as before.
 */
function InertWhile({
  settling,
  children,
}: {
  settling: boolean;
  children: ReactNode;
}) {
  return settling ? (
    <div inert className="contents">
      {children}
    </div>
  ) : (
    children
  );
}

function AddressedActivityPage() {
  const activity = useActivity();
  /*
    The view (Mine, `view=everyone`, `view=archive`) and the open row
    (`item=<row key>`) are the address (#6044, spec § Addresses): each pushes,
    so Back returns to the view and the row before, and the panel's close and
    the Archive's back arrow close by the address's rule. Mine is the bare
    address.
  */
  const address = useAddressParams(ACTIVITY_ADDRESS);
  const { open: openActivityAddress, close: closeActivityAddress } = address;
  // The shared 30s clock the poll cards read: a poll whose time runs out
  // leaves the list within a tick, without a re-read (#4258), and the days
  // and Next stay current while the page is open.
  const now = useNowDate();
  const { isOffline } = useNetwork();
  const { userId, isLoading: userLoading } = useFrappUser();
  const chapterId = useActiveChapterId();
  /*
    The lists this browser last saw for this member and chapter, drawn while
    the read is out (#6131), cut to the member's own rows: nothing that carries
    chat text was kept (`keptActivity`). Only drawing reads `data`. The kept
    lists are inert until the live answer lands, and everything that acts or
    decides (marking read, the snooze wake, the row `item=` names, a dead
    address) reads `activity.data`, so nothing acts on a kept copy.
  */
  const kept = useShellCached<Activity>("activity");
  const fromKept = activity.isPending && !isOffline && kept !== null;
  const data: Activity | undefined =
    activity.data ?? (fromKept ? (kept ?? undefined) : undefined);
  // Held until the viewer is known, as the skeleton was (the panel a row
  // opens draws for the viewer), and until the live answer is in.
  const settling = fromKept || (userLoading && !isOffline);
  const queryClient = useQueryClient();
  const isModuleEnabled = useChapterModuleGate();
  const tasksOn = isModuleEnabled?.("tasks") ?? true;
  // Mine or Everyone's, from the address; the bare address is the member's
  // own (#5578, as the Tasks page did).
  const viewPick: ActivityView =
    address.values[A.view] === EVERYONES_VIEW ? "everyone" : "mine";
  const setViewPick = useCallback(
    (next: ActivityView) =>
      openActivityAddress({
        [A.view]: next === "everyone" ? EVERYONES_VIEW : null,
        [A.item]: null,
        // The task panel belongs to the view it was opened in.
        [A.task]: null,
        [A.group]: null,
        [A.posting]: null,
      }),
    [openActivityAddress],
  );
  const everyoneOffered = useEveryoneOffered(tasksOn);
  const view: ActivityView = everyoneOffered ? viewPick : "mine";
  const summary = useMemo(
    () => (data ? activityWeekSummary(data, now) : null),
    [data, now],
  );
  // The week line picked on this visit. Never stored: the page opens on
  // everything. A line that has left the card (its module turned off, or
  // nothing of its kind in the week's count any more, as on a new week)
  // takes its narrowing with it for good, so the list doesn't narrow itself
  // again when the line comes back. Finishing the last item keeps the line,
  // at "3 of 3", and the list says nothing of that kind is left.
  const [picked, setPicked] = useState<ActivityAgendaFilter>("all");
  const pickedLineGone =
    picked !== "all" &&
    summary !== null &&
    !summary.lines.some((line) => line.id === picked);
  // Adjusted while rendering, as React documents for state that follows a
  // prop: no frame is drawn with the stale pick.
  if (pickedLineGone) setPicked("all");
  const filter: ActivityAgendaFilter =
    picked !== "all" && summary?.lines.some((line) => line.id === picked)
      ? picked
      : "all";
  // What the lists show: the read less what the member snoozed, on the
  // page's own clock, so a snoozed row comes back within a tick of its time
  // (#4982). The week card counts from the whole read: snoozing something
  // doesn't finish it.
  // The event the Now card shows is at the top (#5777), so To do, the week
  // card's Next and the Frapp card leave it out rather than say it twice. One
  // under "+N more on now" keeps its row, since the card doesn't open it.
  const { events: onNow } = useEventsOnNow();
  const visible = useMemo(
    () =>
      data
        ? withoutEvents(activityAwake(data, now), nowCardEventIds(onNow))
        : undefined,
    [data, now, onNow],
  );
  const snoozedRows = useMemo(
    () => (data ? activitySnoozedRows(data, now) : []),
    [data, now],
  );
  const snoozeActions = useActivitySnoozeActions();
  // A read when the soonest snooze ends, for its dot and the badge.
  useActivitySnoozeWake(activity.data);
  // The row last opened here, kept so a row that has left the lists (a vote
  // cast, an archived item) stays open as it was. What is open is the
  // address's `item=`.
  const [opened, setOpened] = useState<ActivityRow | null>(null);
  const itemParam = address.values[A.item];
  // The Archive (#5127) in place of the page.
  const showArchive = address.values[A.view] === ARCHIVE_VIEW;
  const setShowArchive = useCallback(
    (show: boolean) =>
      show
        ? openActivityAddress({
            [A.view]: ARCHIVE_VIEW,
            [A.item]: null,
            [A.task]: null,
            [A.group]: null,
            [A.posting]: null,
          })
        : closeActivityAddress([A.view]),
    [openActivityAddress, closeActivityAddress],
  );
  const showRow = (row: ActivityRow, options?: { replace?: boolean }) => {
    // Opening a row from here is what reads it (#4405). A reminder row has no
    // read to record (`readRef` is null) and is never unread.
    if (row.unread && row.readRef) markRead([row.readRef]);
    setOpened(row);
    openActivityAddress({ [A.item]: row.key }, options);
  };
  // The address's `item=` now, for a late answer from an action started on
  // another row: its close must not close the row open since.
  const itemNow = useRef(itemParam);
  useEffect(() => {
    itemNow.current = itemParam;
  });
  // Dots (#4405): opening a row from here is what reads it; scrolling past
  // doesn't, and neither does acting on the item elsewhere in Frapp.
  const { markRead } = useActivityUnread(activity.data);
  const openFromList = (row: ActivityRow) => {
    // A kept row is drawn, not opened (the lists are inert besides).
    if (settling) return;
    // A link opens in a new tab, a sign-up, form or reminder in chat, a
    // task for everyone on the Tasks board, and minutes on their own page
    // (#5949): no panel.
    if (
      row.kind !== "link" &&
      row.kind !== "card" &&
      row.kind !== "reminder" &&
      row.kind !== "task-group" &&
      row.kind !== "minutes-to-write" &&
      row.kind !== "minutes-draft" &&
      row.kind !== "minutes-notes"
    )
      showRow(row);
    else if (row.unread && row.readRef) markRead([row.readRef]);
  };
  // `/activity?review=<taskId>`: a "submitted a task" notification
  // (`deepLinkFor` in the bell). Opens that task's panel once the read has
  // it, however the list is narrowed; a task no longer in the feed opens
  // nothing. The read is taken again first: the one in hand can predate the
  // submission (the page was open, or its read cached). A task the fresh
  // read doesn't hold (confirmed elsewhere, reopened, past the read's cap,
  // or a copy of a task for everyone other than the one its row names) opens
  // on the board, which opens it, or its group, in the task panel (#5538).
  // The copy a task for everyone's row names opens the group, as the row does.
  const router = useRouter();
  const openReview = async (
    taskId: string,
    view: "review" | "extension" = "review",
  ) => {
    const result = await activity.refetch();
    // A request for more time opens its decision; one already answered opens
    // the task, which says how it was answered (#6096).
    const find =
      view === "extension" ? findActivityExtensionRow : findActivityTaskRow;
    const row = result.data ? find(result.data, taskId, new Date()) : null;
    if (row?.kind === "task-group") {
      router.replace(tasksGroupLink(row.group.id));
    } else if (row) {
      // The notification's mark becomes the row's address, in place, so the
      // panel closes like any row a link opened (§ Addresses).
      showRow(row, { replace: true });
      replaceAddress({
        [A.review]: null,
        [A.extension]: null,
      });
    } else {
      router.replace(tasksTaskLink(taskId));
    }
  };
  const permissions = useMyPermissions();
  // The member's cards, in their order (#5520, `activity.md` § Cards), saved
  // on their account so the phone draws the same page; their role's default
  // until they save one, or while the read is out or failed.
  const layout = useActivityLayout();
  const cardRole = activityCardRole(permissions.data?.permissions);
  const arrangement = useMemo(
    () => arrangeActivityCards(layout.data, cardRole),
    [layout.data, cardRole],
  );
  const { toast } = useToast();
  const saveLayout = useSaveActivityLayout();
  const resetLayout = useResetActivityLayout();
  // Offered only once the member's arrangement and role are known: an
  // editor opened on the default would save it over their own.
  const [editing, setEditing] = useState(false);
  const canEdit = layout.isSuccess && permissions.data !== undefined;
  const finishEditing = (next: ActivityCardArrangement) => {
    setEditing(false);
    if (sameActivityArrangement(next, arrangement)) return;
    saveLayout.mutate(next, {
      onError: () =>
        toast({
          variant: "destructive",
          title: "Couldn't save your cards",
          description: "Your cards are back the way they were saved.",
        }),
    });
  };
  const reminderActions = useActivityReminderActions();
  // Write minutes and No minutes on To do's minutes rows (#5949): each
  // write takes the read again, so the row leaves.
  const minutesActions = useActivityMinutesActions(() =>
    chapterId
      ? queryClient.invalidateQueries({
          queryKey: activityKeys.chapter(chapterId),
          exact: true,
        })
      : Promise.resolve(),
  );
  const actionGate = activityRowActionGate(useSubscriptionGate());
  // Faces on the rows (#4402, item 4), from the roster chat already reads.
  const faceFor = useActivityFaces();

  const agenda = useMemo(
    () => (visible ? activityAgenda(visible, filter, now) : null),
    [visible, filter, now],
  );
  // Only for the roles that review: a member is never shown the card.
  const canConfirmTasks =
    (isModuleEnabled?.("tasks") ?? true) &&
    can("tasks:manage", permissions.data?.permissions);
  const review = useMemo(
    () =>
      visible && data
        ? activityReview(visible, { canConfirmTasks, served: data }, now)
        : null,
    [visible, data, canConfirmTasks, now],
  );
  // What the member made, and the links posted for them, in order.
  const groups = useMemo(
    () => (visible ? activityGroups(visible, now) : []),
    [visible, now],
  );
  // Narrowed to a kind, the page is the To do list alone.
  const below =
    filter === "all"
      ? groups.filter(
          (group) => group.rows.length > 0 || group.unavailable.length > 0,
        )
      : [];
  // The waiting reviews a review steps through (#4693), however the list is
  // narrowed.
  const reviewQueue = useMemo(
    () => (visible ? activityReviewQueue(visible, now) : []),
    [visible, now],
  );
  /*
    The row `item=` names, wherever it is: the lists as shown first (a fresh
    row after a re-read), then the whole read unnarrowed (a row the week
    line filters out, the event on the Now card), then the Archive's rows
    while the Archive is open. A row the page opened itself and that has
    since left them all stays open as it was (`opened`).
  */
  const archiveRead = useActivityArchive({
    enabled: showArchive && itemParam !== null,
  });
  const listedRow = useMemo(() => {
    // A kept row never opens: its panel would act on a week-old copy.
    if (itemParam === null || settling) return undefined;
    const match = (row: ActivityRow) => row.key === itemParam;
    const shown = [
      ...(agenda?.rows ?? []),
      ...(review?.rows ?? []),
      ...groups.flatMap((group) => group.rows),
      ...snoozedRows,
    ].find(match);
    if (shown || !activity.data) return shown;
    const whole = activityAwake(activity.data, now);
    return (
      activityAgenda(whole, "all", now).rows.find(match) ??
      activityGroups(whole, now)
        .flatMap((group) => group.rows)
        .find(match) ??
      (showArchive && archiveRead.data
        ? activityArchiveGroups(archiveRead.data, userId, now)
            .flatMap((group) => group.rows)
            .find(match)
        : undefined)
    );
  }, [
    agenda,
    review,
    groups,
    snoozedRows,
    itemParam,
    settling,
    activity.data,
    now,
    showArchive,
    archiveRead.data,
    userId,
  ]);
  const openRow =
    itemParam === null || settling
      ? null
      : (listedRow ?? (opened?.key === itemParam ? opened : null));
  // A row the address names that the read doesn't hold, and this page didn't
  // open (a link, Back or a reload to something finished or gone): said in
  // its place, and taken out of the address. Under the Archive it waits for
  // the Archive's read.
  const deadItem = useDeadAddressParam(
    A.item,
    itemParam,
    !settling &&
      activity.data !== undefined &&
      (!showArchive || archiveRead.data !== undefined) &&
      itemParam !== null &&
      openRow === null,
  );

  // The views beside the title, on the page itself (not over the editor or
  // the Archive, which are Mine's).
  const views =
    everyoneOffered && !editing && !showArchive ? (
      <PageViews>
        <ViewLabels
          label="Whose tasks"
          options={ACTIVITY_VIEWS}
          value={view}
          onChange={setViewPick}
        />
      </PageViews>
    ) : null;
  // The links' readers. First in every branch below, so switching views or
  // a read settling never remounts them and handles a link twice.
  const params = (
    <Suspense fallback={null}>
      <ViewParam
        onEveryone={() => {
          // A link is a deliberate move: it leaves the editor.
          setEditing(false);
        }}
        onTaskLink={() => {
          if (showArchive) replaceAddress({ [A.view]: null });
        }}
      />
      <ReviewParam
        open={async (taskId, kind) => {
          // A review opens on Mine, where its panel is.
          if (viewPick !== "mine") replaceAddress({ [A.view]: null });
          await openReview(taskId, kind);
        }}
      />
    </Suspense>
  );
  // Mine's task parts (#5948), drawn while the page's own read loads or
  // fails too, so a `?task=` link still opens its panel.
  const mineTasks = tasksOn ? (
    <TasksBoard
      part="mine"
      onShowEveryone={
        everyoneOffered ? () => setViewPick("everyone") : undefined
      }
    />
  ) : null;
  if (view === "everyone") {
    return (
      <>
        {params}
        {views}
        <TasksBoard part="everyone" />
      </>
    );
  }

  if (isOffline && anyReadUncached(activity)) {
    return (
      <>
        {params}
        {views}
        <OfflineState
          title="Activity unavailable offline"
          description="Reconnect to see your week and what's left to do."
          onRetry={() => void activity.refetch()}
        />
      </>
    );
  }
  // Held until the viewer is known (as the Events page holds its view): the
  // panel a row opens draws for the viewer.
  // Now has its own read (#5777): a meeting on stays at the top while the
  // page's read loads or fails.
  // Nothing to draw yet (no answer, and none kept), or the viewer is still
  // out on a first visit. With a kept copy the page stays drawn, inert,
  // rather than going back to the skeleton when the answer beats the viewer.
  // The Archive draws its own read for the viewer, so it waits for both.
  if (
    (data === undefined && activity.isPending) ||
    (userLoading && !isOffline && kept === null) ||
    (showArchive && settling)
  ) {
    return (
      <>
        {params}
        <div className="space-y-8">
          {views}
          <NowCard />
          {mineTasks}
          <ActivityPageSkeleton />
        </div>
      </>
    );
  }
  // Only with nothing to show: a refetch that fails (this page refetches after
  // every action) keeps the list it already has rather than replacing it, and
  // the open panel with it, by an error page. The same guard as the task board.
  if (activity.isError && !data) {
    return (
      <>
        {params}
        <div className="space-y-8">
          {views}
          <NowCard />
          {mineTasks}
          <ErrorState
            title="Couldn't load your activity"
            description={describeLoadFailure(activity.error)}
            onRetry={() => void activity.refetch()}
          />
        </div>
      </>
    );
  }

  // The standing too: a check-in or approval from a row here moves it.
  const reread = (): Promise<unknown> =>
    chapterId
      ? Promise.all([
          queryClient.invalidateQueries({
            queryKey: activityKeys.chapter(chapterId),
            exact: true,
          }),
          queryClient.invalidateQueries({
            queryKey: activityStandingKeys.chapter(chapterId),
            exact: true,
          }),
          // And the Archive (#5127): acting on a row can finish it, or
          // change one opened from the Archive.
          queryClient.invalidateQueries({
            queryKey: activityArchiveKeys.chapter(chapterId),
            exact: true,
          }),
        ])
      : Promise.resolve();
  const refresh = () => void reread();
  // Acting on an item from Activity reads it, as opening it does (#4402).
  const actedOnRow = (row: ActivityRow) => {
    if (row.unread && row.readRef) markRead([row.readRef]);
    return reread();
  };
  const kit: RowKit = {
    snooze: snoozeActions,
    reminderActions,
    minutes: minutesActions,
    rowActions: { gate: actionGate, onActed: actedOnRow },
    onOpen: openFromList,
  };
  // The approve row's queue.
  const rowOnCard = (item: ActivityRow): ReactNode => (
    <Row key={item.key} row={item} kit={kit} onCard />
  );
  // Each card the member may move or hide, where their arrangement puts it.
  // A card with nothing in it is null. The Frapp card is the phone's for now
  // (#5520 step 5), so web keeps its place in the order and draws nothing.
  const running = below.find((g) => g.id === "running") ?? null;
  const cards: Record<ActivityCardKey, ReactNode> = {
    nudge: null,
    todo: agenda ? (
      <ToDoSection
        days={agenda.days}
        unavailable={agenda.unavailable}
        filter={filter}
        onShowAll={() => {
          // The note and its button leave with the narrowing, so the ring
          // that set it takes the focus they held.
          document.getElementById("activity-week-ring")?.focus();
          setPicked("all");
        }}
        kit={kit}
      />
    ) : null,
    running:
      filter === "all" && (review || running) ? (
        <RunningSection
          review={
            review ? <ReviewCard review={review} renderRow={rowOnCard} /> : null
          }
          count={activityRunningCount(review, running)}
          group={running}
          kit={kit}
        />
      ) : null,
  };

  return (
    <>
      {params}
      <ActivityFaces.Provider value={faceFor}>
        <div className="@container">
          {editing ? (
            <ActivityEditor
              initial={arrangement}
              role={cardRole}
              saved={layout.data?.saved ?? false}
              onDone={finishEditing}
              onReset={() => {
                setEditing(false);
                resetLayout.mutate(undefined, {
                  onError: () =>
                    toast({
                      variant: "destructive",
                      title: "Couldn't reset your cards",
                    }),
                });
              }}
            />
          ) : showArchive ? (
            <ArchiveView
              viewerId={userId}
              now={now}
              onBack={() => setShowArchive(false)}
              onOpen={openFromList}
            />
          ) : (
            <div className="space-y-8">
              {/* The week and the page's one action, in the header beside the
                title (#5779), where a full-width Edit Activity button and the
                week card were. */}
              <PageActions>
                {summary ? (
                  <InertWhile settling={settling}>
                    <WeekRing
                      summary={summary}
                      filter={filter}
                      onFilter={setPicked}
                    />
                  </InertWhile>
                ) : null}
                {canEdit ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditing(true)}
                  >
                    Edit Activity
                  </Button>
                ) : null}
              </PageActions>
              {views}
              {deadItem !== null ? (
                // A row from the address that isn't here (§ Addresses).
                <p role="status" className="text-sm text-muted-foreground">
                  That item isn&apos;t on your Activity any more. It may be
                  finished or removed.
                </p>
              ) : null}
              <NowCard />
              {mineTasks}
              {/* Kept or not yet the viewer's: drawn, not acted on. */}
              <div
                className="space-y-8"
                inert={settling}
                aria-busy={settling || undefined}
              >
                {arrangement.shown.map((key) => (
                  <Fragment key={key}>{cards[key]}</Fragment>
                ))}
                {snoozedRows.length > 0 ? (
                  <SnoozedSection rows={snoozedRows} kit={kit} />
                ) : null}
              </div>
              {/* What is finished left the page; it is one press away (#5127). */}
              <Button
                type="button"
                variant="link"
                size="sm"
                className="px-2"
                onClick={() => setShowArchive(true)}
              >
                Archive
              </Button>
            </div>
          )}

          <ActivityPanel
            row={openRow}
            viewerId={userId}
            onClose={(key) => {
              // A late answer from one row's action must not close another row
              // the member has since opened.
              if (key === undefined || itemNow.current === key) {
                closeActivityAddress([A.item]);
              }
              // The cards write through their own hooks (a task's status, a
              // check-in), which this page's read does not hear about, so it is
              // re-read when the panel closes by hand. An action's own close
              // (`key` given) has already re-read through `onActed`.
              if (key === undefined) refresh();
            }}
            onActed={refresh}
            reviewQueue={{
              after: (key) => {
                const at = reviewQueue.findIndex((item) => item.key === key);
                return at === -1
                  ? reviewQueue.filter((item) => item.key !== key)
                  : // Only those after it: one before it was confirmed or
                    // skipped already, and the list still holds the skipped.
                    reviewQueue.slice(at + 1);
              },
              // The next review replaces the one done, so Back closes the
              // panel rather than stepping back through the queue.
              open: (row: ActivityRow) => showRow(row, { replace: true }),
            }}
          />
        </div>
      </ActivityFaces.Provider>
    </>
  );
}
