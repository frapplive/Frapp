"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { handEventFormPrefill } from "@repo/chat-core/event-form";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  type DraftMinutes,
  type EventMinutes,
  type MinutesComingUpRow,
  type MinutesDecisionRow,
  type MinutesPartRow,
  type MinutesPeople,
  type MinutesTaskRow,
  type MinutesTasksFilter,
  type MinutesYoursRow,
  type PostedMinutes,
} from "@repo/hooks/event-minutes";
import {
  minutesComingUpMeta,
  minutesPeopleSections,
  minutesTabEntries,
  minutesTabsShown,
  minutesTasksView,
  useMinutesCanAddEvents,
  useMinutesItemTask,
  useMinutesDecisionsOpened,
  useMinutesShownRows,
  withDraftActionItem,
} from "@repo/hooks/minutes-tabs-view";
import {
  MINUTES_DECISIONS_SHOWN,
  MINUTES_PEOPLE_SHOWN,
  MINUTES_PERSON_STATUS,
  MINUTES_TASKS_SHOWN,
  MINUTES_EDITOR_COPY,
  MINUTES_PAGE_COPY,
  MINUTES_TAB_COPY,
  MINUTES_YOURS_STATUS,
  MINUTES_DRAFT_COPY,
  MEETING_TELL_MESSAGE_MAX_LENGTH,
  eventWebHref,
  moreLabel,
  withActionItemWho,
  withTellMessage,
  withTellRecipient,
  withoutTell,
  type ActionItemWho,
  type MeetingActionItem,
  type MinutesDraftTaskRow,
  type MinutesDraftTellRow,
  type MinutesPart,
  type MinutesTab,
} from "@repo/validation";
import { newEventOnPath, taskPagePath } from "../tasks/task-paths";
import { Button } from "../ui/button";
import { DateField } from "../ui/date-field";
import { TextField } from "../ui/field";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { cn } from "../ui/cn";
import { TaskCircle } from "../ui/day-list";
import { Face, FaceStack } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { FilterButton } from "../ui/pane-header";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice, type SegmentOption } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { S } from "../ui/symbol";
import { useUnsavedGuard } from "../ui/unsaved-guard";
import { errorToast, toast } from "../ui/toast";
import { IconButton } from "../ui/icon-button";
import { toastLine } from "../root/toast-bridge";
import { Chip } from "../ui/chip";
import { ActionItemWhoChip } from "./action-item-who";
import { TellRecipientChip } from "./tell-recipient";

export { minutesTabsShown };

/** Minutes drawn under the tabs: posted, or the reader's own draft (3B7). */
export type TabbedEventMinutes = Extract<
  EventMinutes,
  { status: "posted" } | { status: "draft" }
>;

/**
 * A posted meeting's tabs on its event page (cutover 3B2 and 3B3, #7280 and
 * #7286; R7Meeting, R7Notes, R3EventPast, R7Phones 4): Summary, what is the
 * member's and what happened; Notes, the record; Tasks, every task the
 * meeting made; People, who came. What each tab holds, in its order and its
 * words, is `useEventMinutes` (`@repo/hooks/event-minutes`), which the
 * phone's `apps/mobile/frapp/events/minutes-tabs.tsx` draws too.
 *
 * A Notes row opens its part on its own page (3B4, `minutes-part.tsx`).
 *
 * The reader's own draft is reviewed under the same tabs before it posts
 * (3B7, #7289; R7Draft): Summary and Notes as they will read, Coming up
 * read only, and Tasks as the action items stand, each with a name and a
 * date to set, saved through the one-page editor's own save.
 */
export function minutesTabPanels({
  minutes,
  people,
  onOpenPart,
  onMakeTask,
}: {
  minutes: TabbedEventMinutes;
  /** `null` where the chapter shows readers no attendance: no People tab. */
  people: MinutesPeople | null;
  onOpenPart: (part: MinutesPart) => void;
  /** A Not tasks row's Make a task (#6062): the page opens the form. */
  onMakeTask: (row: MinutesTaskRow) => void;
}): {
  tabs: readonly MinutesTab[];
  /** Each tab's name, and a draft's Tasks count of what has nobody yet. */
  entries: (SegmentOption<MinutesTab> & { content: ReactNode })[];
} {
  const content = {
    summary: (
      <MinutesSummary
        summary={minutes.summary}
        draft={minutes.status === "draft"}
      />
    ),
    notes: <MinutesNotes notes={minutes.notes} onOpenPart={onOpenPart} />,
    tasks:
      minutes.status === "draft" ? (
        <DraftTasksTab minutes={minutes} />
      ) : (
        <MinutesTasksTab
          meetingId={minutes.meeting.id}
          tasks={minutes.tasks}
          onMakeTask={onMakeTask}
        />
      ),
    people: people ? <MinutesPeopleTab people={people} /> : null,
  } satisfies Record<MinutesTab, ReactNode>;
  return {
    tabs: minutesTabsShown(minutes.tabs, people),
    entries: minutesTabEntries(minutes, people).map(
      ({ value, label, unassigned }) => ({
        value,
        label,
        // A draft's Tasks counts what has nobody yet, in the warning colour.
        ...(unassigned !== null
          ? { count: unassigned, countTone: "warn" as const }
          : {}),
        content: content[value],
      }),
    ),
  };
}

/** Summary (R7Meeting): yours, In short, Coming up. */
function MinutesSummary({
  summary,
  draft,
}: {
  summary: PostedMinutes["summary"];
  /** A draft adds nothing to the calendar before it posts. */
  draft: boolean;
}) {
  const canAddEvents = useMinutesCanAddEvents(draft);
  return (
    <>
      {summary.yours.length > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader
            title={MINUTES_TAB_COPY.yours}
            count={summary.yours.length}
          />
          <Group>
            {summary.yours.map((row) => (
              <YoursRow key={row.index} row={row} />
            ))}
          </Group>
        </section>
      ) : null}
      {summary.inShort ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title={summary.inShort.heading} />
          <ul className="fr:m-0 fr:flex fr:list-disc fr:flex-col fr:gap-2 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:py-3 fr:pr-control-inset fr:pl-8 fr:text-body fr:text-text">
            {summary.inShort.lines.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {summary.comingUp.length > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader
            title={MINUTES_PAGE_COPY.comingUp}
            count={summary.comingUp.length}
          />
          <Group>
            {summary.comingUp.map((row, index) => (
              <ComingUpRow
                key={`${row.date}-${index}`}
                row={row}
                canAdd={canAddEvents}
              />
            ))}
          </Group>
        </section>
      ) : null}
    </>
  );
}

/**
 * One of the reader's action items: done or not as its symbol, and the task
 * it became, opened on its page in Calendar (3A8, #7007) when the reader may.
 */
function YoursRow({ row }: { row: MinutesYoursRow }) {
  const { status, word } = MINUTES_YOURS_STATUS[row.status];
  return (
    <Row
      lead={<StatusSymbol status={status} word={word} />}
      title={row.title}
      meta={row.meta ?? undefined}
      href={row.taskId ? taskPagePath(row.taskId) : undefined}
    />
  );
}

/**
 * A date the meeting named: its day, what it is, and its event when it has
 * one. One with none offers Add to Calendar (R7Meeting) to whoever may make
 * an event, which opens New event on that day with its words as the name
 * (3A9, #7008).
 */
function ComingUpRow({
  row,
  canAdd,
}: {
  row: MinutesComingUpRow;
  canAdd: boolean;
}) {
  const router = useRouter();
  return (
    <Row
      title={row.day}
      meta={minutesComingUpMeta(row)}
      href={row.eventId ? eventWebHref(row.eventId) : undefined}
      trailing={
        row.eventId ? (
          <S.open
            aria-hidden="true"
            className="fr:size-icon fr:text-text-faint"
          />
        ) : canAdd ? (
          <LinkButton
            onClick={() => {
              handEventFormPrefill({ name: row.text, date: row.date });
              router.push(newEventOnPath(row.date));
            }}
          >
            {MINUTES_PAGE_COPY.addToCalendar}
          </LinkButton>
        ) : undefined
      }
    />
  );
}

/** Notes (R7Notes): decisions open in place, tabled, then the long parts. */
function MinutesNotes({
  notes,
  onOpenPart,
}: {
  notes: PostedMinutes["notes"];
  onOpenPart: (part: MinutesPart) => void;
}) {
  return (
    <>
      {notes.decisions.length > 0 ? (
        <Decisions decisions={notes.decisions} />
      ) : null}
      {notes.tabled.length > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader
            title={MINUTES_PAGE_COPY.tabled}
            count={notes.tabled.length}
          />
          <Group>
            {notes.tabled.map((item, index) => (
              <Row
                key={index}
                title={item.text}
                meta={item.from || undefined}
              />
            ))}
          </Group>
        </section>
      ) : null}
      {notes.parts.length > 0 ? (
        <Group>
          {notes.parts.map((row) => (
            <PartRow
              key={row.part}
              row={row}
              onOpen={() => onOpenPart(row.part)}
            />
          ))}
        </Group>
      ) : null}
    </>
  );
}

function PartRow({ row, onOpen }: { row: MinutesPartRow; onOpen: () => void }) {
  return (
    <Row
      title={row.label}
      onOpen={onOpen}
      trailing={
        <>
          {row.count ? (
            <span className="fr:text-meta fr:text-text-muted fr:tabular-nums">
              {row.count}
            </span>
          ) : null}
          <S.open
            aria-hidden="true"
            className="fr:size-icon fr:text-text-faint"
          />
        </>
      }
    />
  );
}

/**
 * Decisions, each opening in place: the headline, the vote under it, the
 * full text once opened. The first is open; three show, then "Show all N"
 * (R7Notes).
 */
function Decisions({ decisions }: { decisions: MinutesDecisionRow[] }) {
  const { isOpen, toggle } = useMinutesDecisionsOpened();
  const { visible, cuts, moreLabel, toggleAll } = useMinutesShownRows(
    decisions,
    MINUTES_DECISIONS_SHOWN,
  );
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={MINUTES_PAGE_COPY.decisions}
        count={decisions.length}
      />
      <Group>
        {visible.map((decision, index) => (
          <DecisionRow
            key={index}
            decision={decision}
            open={isOpen(index)}
            onToggle={() => toggle(index)}
          />
        ))}
        {cuts ? (
          <div className="fr:border-t fr:border-line fr:px-control-inset fr:py-3">
            <LinkButton track="minutes-tabs: more label" onClick={toggleAll}>
              {moreLabel}
            </LinkButton>
          </div>
        ) : null}
      </Group>
    </section>
  );
}

function DecisionRow({
  decision,
  open,
  onToggle,
}: {
  decision: MinutesDecisionRow;
  open: boolean;
  onToggle: () => void;
}) {
  // A decision with nothing more to read than its headline doesn't open.
  const opens = decision.text !== null;
  const Chevron = open ? S.collapse : S.expand;
  const head = (
    <>
      <span className="fr:min-w-0 fr:flex-1">
        <span className="fr:block fr:text-body fr:font-semibold fr:text-text">
          {decision.title}
        </span>
        {decision.vote ? (
          <span className="fr:block fr:text-meta fr:text-text-muted">
            {decision.vote}
          </span>
        ) : null}
      </span>
      {opens ? (
        <Chevron
          aria-hidden="true"
          className="fr:size-icon fr:shrink-0 fr:text-text-faint"
        />
      ) : null}
    </>
  );
  return (
    <div
      role="listitem"
      className="fr:border-t fr:border-line fr:first:border-t-0"
    >
      {opens ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className={cn(
            "fr:flex fr:min-h-row fr:w-full fr:cursor-pointer fr:items-start fr:gap-3.5 fr:border-0 fr:bg-transparent fr:px-control-inset fr:py-2.5 fr:text-left fr:hover:bg-fill-hover",
            FOCUS_CLASS,
          )}
        >
          {head}
        </button>
      ) : (
        <div className="fr:flex fr:min-h-row fr:items-start fr:gap-3.5 fr:px-control-inset fr:py-2.5">
          {head}
        </div>
      )}
      {opens && open ? (
        <p className="fr:m-0 fr:px-control-inset fr:pb-3 fr:text-label fr:text-text-muted">
          {decision.text}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Tasks (R3EventPast): Open with how many are overdue, Done, then what the
 * minutes hold that never became a task. Whose tasks is the Filter button's
 * (Paul, 2026-11-24 and 12-01: no switcher over a list), held on this page
 * only; while Mine is on, a line over the list says so with its Show all.
 * Until the marks are read none of it shows: any item may already be a task.
 */
function MinutesTasksTab({
  meetingId,
  tasks,
  onMakeTask,
}: {
  meetingId: string;
  tasks: PostedMinutes["tasks"];
  onMakeTask: (row: MinutesTaskRow) => void;
}) {
  const [filter, setFilter] = useState<MinutesTasksFilter>("all");
  const copy = MINUTES_PAGE_COPY.tasks;
  if (tasks.status === "loading") {
    return (
      <Skeleton label={copy.loading}>
        <SkeletonRow />
        <SkeletonRow />
      </Skeleton>
    );
  }
  if (tasks.status === "error") {
    return (
      <ErrorCard
        title={copy.cantLoad}
        error={tasks.error}
        retrying={tasks.retrying}
        onRetry={tasks.retry}
      />
    );
  }
  const { sections, options } = minutesTasksView(tasks, filter);
  const filterButton = (
    <FilterButton count={filter === "mine" ? 1 : 0}>
      <Choice<MinutesTasksFilter>
        track="minutes-tabs: whose"
        label={copy.whose}
        options={options}
        value={filter}
        onChange={setFilter}
      />
    </FilterButton>
  );
  return (
    <>
      {filter === "mine" ? (
        <div className="fr:flex fr:items-center fr:justify-between fr:text-meta fr:text-text-muted">
          {copy.mineOnly}
          <LinkButton
            track="minutes-tabs: show all"
            size="meta"
            onClick={() => setFilter("all")}
          >
            {MINUTES_PAGE_COPY.showAll(tasks.total)}
          </LinkButton>
        </div>
      ) : null}
      {tasks.total === 0 ? <EmptyLine>{copy.none}</EmptyLine> : null}
      {sections.map((section) =>
        section.rows.length > 0 || section.filterable ? (
          <CutSection
            key={`${section.key}-${filter}`}
            title={section.title}
            count={section.count}
            action={section.filterable ? filterButton : undefined}
            rows={section.rows}
            shown={MINUTES_TASKS_SHOWN}
            render={(row) =>
              row.makeable ? (
                <MakeableTaskRow
                  key={row.index}
                  meetingId={meetingId}
                  row={row}
                  onMakeTask={() => onMakeTask(row)}
                />
              ) : (
                <TaskRow key={row.index} row={row} />
              )
            }
          />
        ) : null,
      )}
    </>
  );
}

/**
 * A draft's Tasks (R7Draft): To tell, the messages Post sends first (#7531),
 * then Assigned, what becomes a task when it posts, then Suggested tasks,
 * which have nobody yet (their count in the warning colour); three of each, then Show all. A To tell row's
 * recipient is a chip, and its ⋯ edits the message, makes it a task or
 * removes it; a task row's who and date are chips, and ⋯ removes it. Every
 * change is the draft's own edit, which saves itself as the editor does.
 */
function DraftTasksTab({ minutes }: { minutes: DraftMinutes }) {
  const { tasks, editor } = minutes;
  const copy = MINUTES_DRAFT_COPY;
  const items = editor.draft.content.action_items;
  const change = (
    index: number,
    next: (item: MeetingActionItem) => MeetingActionItem | null,
  ) => editor.edit({ action_items: withDraftActionItem(items, index, next) });
  const render = (row: MinutesDraftTaskRow) => (
    <DraftTaskRow
      key={row.index}
      row={row}
      onChange={(next) => change(row.index, next)}
    />
  );
  if (tasks.total === 0) return <EmptyLine>{copy.none}</EmptyLine>;
  return (
    <>
      {tasks.tell.length > 0 ? (
        <CutSection
          title={copy.toTell}
          count={tasks.tell.length}
          rows={tasks.tell}
          shown={MINUTES_TASKS_SHOWN}
          render={(row) => (
            <DraftTellRow
              key={row.index}
              row={row}
              onChange={(next) => change(row.index, next)}
            />
          )}
        />
      ) : null}
      {tasks.named.length > 0 ? (
        <CutSection
          title={copy.hasSomeone}
          count={tasks.named.length}
          rows={tasks.named}
          shown={MINUTES_TASKS_SHOWN}
          render={render}
        />
      ) : null}
      {tasks.nobody.length > 0 ? (
        <CutSection
          title={copy.nobodyNamed}
          count={tasks.nobody.length}
          countTone="warn"
          rows={tasks.nobody}
          shown={MINUTES_TASKS_SHOWN}
          render={render}
        />
      ) : null}
    </>
  );
}

function DraftTaskRow({
  row,
  onChange,
}: {
  row: MinutesDraftTaskRow;
  onChange: (
    next: (item: MeetingActionItem) => MeetingActionItem | null,
  ) => void;
}) {
  const copy = MINUTES_DRAFT_COPY;
  const entries: MenuEntry[] = [
    ...(row.due
      ? [
          {
            label: MINUTES_EDITOR_COPY.actionItem.removeDue,
            icon: <S.removeDate />,
            onSelect: () => onChange((item) => ({ ...item, due_date: null })),
          } satisfies MenuEntry,
        ]
      : []),
    {
      label: copy.remove,
      track: "minutes-tabs: remove",
      icon: <S.delete />,
      danger: true,
      onSelect: () => onChange(() => null),
    },
  ];
  return (
    <Row
      title={row.title}
      trailing={
        <span className="fr:flex fr:shrink-0 fr:items-center fr:gap-2">
          <ActionItemWhoChip
            label={copy.who(row.title)}
            who={row.who}
            onChange={(who) => onChange((item) => withActionItemWho(item, who))}
          />
          <DateField
            size="chip"
            label={copy.due(row.title)}
            placeholder={copy.addDate}
            value={row.due}
            onChange={(due_date) => onChange((item) => ({ ...item, due_date }))}
          />
          <MoreMenu
            size="small"
            label={moreLabel(row.title)}
            entries={entries}
          />
        </span>
      }
    />
  );
}

/**
 * An action item that only tells someone (#7531): its message, then who it
 * goes to as a chip. ⋯ edits the message in place (Enter or Save keeps it,
 * Escape or Cancel leaves it), makes it a task, or removes it.
 */
function DraftTellRow({
  row,
  onChange,
}: {
  row: MinutesDraftTellRow;
  onChange: (
    next: (item: MeetingActionItem) => MeetingActionItem | null,
  ) => void;
}) {
  const copy = MINUTES_DRAFT_COPY;
  const [editing, setEditing] = useState<string | null>(null);
  const guard = useUnsavedGuard({
    changed: editing !== null && editing !== row.message,
  });
  const cancel = () => guard.attempt(() => setEditing(null));
  const save = () => {
    if (editing === null || !editing.trim()) return;
    onChange((item) => withTellMessage(item, editing));
    setEditing(null);
  };
  if (editing !== null) {
    return (
      <>
        <div
          role="listitem"
          className="fr:flex fr:flex-col fr:gap-2 fr:border-t fr:border-line fr:px-control-inset fr:py-2.5 fr:first:border-t-0"
        >
          <TextField
            size="base"
            aria-label={copy.message}
            maxLength={MEETING_TELL_MESSAGE_MAX_LENGTH}
            value={editing}
            autoFocus
            onChange={(event) => setEditing(event.target.value)}
            onKeyDown={(event) => {
              // Enter that ends an IME composition picks the word, not Save.
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                save();
              } else if (event.key === "Escape") {
                event.preventDefault();
                cancel();
              }
            }}
          />
          <span className="fr:flex fr:justify-end fr:gap-2">
            <Button
              track="minutes-tabs: cancel edit"
              size="small"
              onClick={cancel}
            >
              {copy.cancelEdit}
            </Button>
            <Button
              track="minutes-tabs: save message"
              size="small"
              variant="main"
              unmet={editing.trim() ? null : copy.messageNeeded}
              onClick={save}
            >
              {copy.saveMessage}
            </Button>
          </span>
        </div>
        {guard.dialog}
      </>
    );
  }
  const entries: MenuEntry[] = [
    {
      label: copy.editMessage,
      track: "minutes-tabs: edit message",
      icon: <S.edit />,
      onSelect: () => setEditing(row.message),
    },
    {
      label: copy.makeTask,
      track: "minutes-tabs: make task",
      icon: <S.task />,
      onSelect: () => onChange(withoutTell),
    },
    {
      label: copy.remove,
      track: "minutes-tabs: remove",
      icon: <S.delete />,
      danger: true,
      onSelect: () => onChange(() => null),
    },
  ];
  // The row's own frame, not `Row`: its meta line truncates, which would
  // clip the chip's focus ring (as the phone's draft rows stack theirs).
  return (
    <div
      role="listitem"
      className="fr:flex fr:min-h-row fr:items-start fr:gap-3.5 fr:border-t fr:border-line fr:px-control-inset fr:py-2.5 fr:first:border-t-0"
    >
      <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:items-start fr:gap-1.5">
        <span className="fr:text-body fr:text-text">{row.message}</span>
        <TellRecipientChip
          row={row}
          onPick={(to) => onChange((item) => withTellRecipient(item, to))}
        />
      </div>
      <MoreMenu size="small" label={moreLabel(row.message)} entries={entries} />
    </div>
  );
}

/**
 * A section of rows that shows its first few, then Show all (the minutes'
 * preview rule, `minutesPreviewCuts`): Tasks' and People's sections.
 */
function CutSection<T>({
  title,
  count,
  countTone,
  action,
  rows,
  shown,
  render,
}: {
  title: string;
  count: ReactNode;
  countTone?: "warn";
  action?: ReactNode;
  rows: readonly T[];
  shown: number;
  render: (row: T) => ReactNode;
}) {
  const { visible, cuts, moreLabel, toggleAll } = useMinutesShownRows(
    rows,
    shown,
  );
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={title}
        count={count}
        countTone={countTone}
        action={action}
      />
      {rows.length > 0 ? (
        <Group>
          {visible.map(render)}
          {cuts ? (
            <div className="fr:border-t fr:border-line fr:px-control-inset fr:py-3">
              <LinkButton track="minutes-tabs: more label" onClick={toggleAll}>
                {moreLabel}
              </LinkButton>
            </div>
          ) : null}
        </Group>
      ) : null}
    </section>
  );
}

/** The most faces a row stacks at its end. */
const FACES_SHOWN = 3;

/**
 * One action item: where its task stands as its symbol (the task circle for
 * one never made a task), who and when on its line, the faces of whoever has
 * it. It opens its task for a reader the marks give the task's id: one with
 * `tasks:manage`, or the member it went to (#6062).
 */
function TaskRow({ row }: { row: MinutesTaskRow }) {
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  return (
    <Row
      lead={
        row.status ? (
          <StatusSymbol {...MINUTES_YOURS_STATUS[row.status]} />
        ) : (
          <TaskCircle overdue={false} />
        )
      }
      title={row.title}
      meta={row.meta}
      href={
        row.event
          ? eventWebHref(row.event.id)
          : row.taskId
            ? taskPagePath(row.taskId)
            : undefined
      }
      trailing={
        row.event ? (
          // It became an event (#8159): the event's chip, and the row opens it.
          <Chip
            lead={<S.calendar aria-hidden="true" className="fr:size-icon" />}
          >
            {row.event.name}
          </Chip>
        ) : row.faces.length > 0 ? (
          <FaceStack>
            {row.faces.slice(0, FACES_SHOWN).map((userId) => (
              <Face
                key={userId}
                size="small"
                name={nameFor(userId) ?? null}
                src={avatarFor(userId)}
                tint={avatarTintFor(userId)}
              />
            ))}
          </FaceStack>
        ) : undefined
      }
    />
  );
}

/**
 * A Not tasks row, for a reader who may give tasks (#6062; Winston,
 * 2026-11-25: "i want to be able to assign people to tasks from the
 * minutes"): Assign, a people chip whose picks make the task theirs once
 * the finder closes, and ⋯ (a right click too) with Make a task, New task's
 * own form opened on the item. Either way the task is made over the
 * action-item route, linked to the minutes, and the row turns into an Open
 * task with its faces.
 */
function MakeableTaskRow({
  meetingId,
  row,
  onMakeTask,
}: {
  meetingId: string;
  row: MinutesTaskRow;
  onMakeTask: () => void;
}) {
  const copy = MINUTES_PAGE_COPY.tasks;
  const make = useMinutesItemTask(meetingId);
  const [who, setWho] = useState<ActionItemWho>({ kind: "nobody" });
  const send = async () => {
    const outcome = await make.assign(row, who);
    if (!outcome) return;
    // A refusal keeps the picks, so trying again needs no picking again.
    if (outcome.ok) setWho({ kind: "nobody" });
    if (outcome.ok)
      toast({ line: outcome.line, track: "minutes-tabs: outcome line" });
    else
      errorToast({
        line: toastLine(outcome.line, outcome.detail),
        track: "minutes-tabs: outcome line",
      });
  };
  return (
    <Row
      lead={<TaskCircle overdue={false} />}
      title={row.title}
      meta={row.meta}
      trailing={
        <span className="fr:flex fr:shrink-0 fr:items-center fr:gap-2">
          <ActionItemWhoChip
            label={copy.assignLabel(row.title)}
            placeholder={copy.assign}
            offerInvited={false}
            who={who}
            onChange={setWho}
            onDone={() => void send()}
            // Escape or a click away is a change of mind: nothing is made.
            onDismiss={() => setWho({ kind: "nobody" })}
          />
          <IconButton
            track="minutes-tabs: make task"
            size="small"
            label={copy.makeTaskOf(row.title)}
            word={copy.makeTask}
            onClick={onMakeTask}
          >
            <S.task aria-hidden="true" />
          </IconButton>
        </span>
      }
    />
  );
}

/**
 * People (R7Phones 4): Didn't come, then Came, each symbol the way they were
 * marked; eight show, then Show all. Whoever takes attendance marks it in
 * People instead (`take-attendance.tsx`), so never reads this.
 */
function MinutesPeopleTab({ people }: { people: MinutesPeople }) {
  const { avatarTintFor } = useMemberDisplayNames();
  const copy = MINUTES_PAGE_COPY.people;
  const sections = minutesPeopleSections(people);
  return (
    <>
      {people.missed.length + people.came.length === 0 ? (
        <EmptyLine>{copy.nobody}</EmptyLine>
      ) : null}
      {sections.map((section) =>
        section.rows.length > 0 ? (
          <CutSection
            key={section.key}
            title={section.title}
            count={section.rows.length}
            rows={section.rows}
            shown={MINUTES_PEOPLE_SHOWN}
            render={(person) => (
              <Row
                key={person.userId}
                lead={
                  <Face
                    name={person.name}
                    src={person.avatarUrl}
                    tint={avatarTintFor(person.userId)}
                  />
                }
                title={person.name}
                trailing={
                  <StatusSymbol {...MINUTES_PERSON_STATUS[person.status]} />
                }
              />
            )}
          />
        ) : null,
      )}
    </>
  );
}
