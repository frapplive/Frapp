"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { handEventFormPrefill } from "@repo/chat-core/event-form";
import { useComingUpTracking } from "@repo/hooks/coming-up-tracking";
import { ChevronDown, ChevronRight, ChevronUp } from "lucide-react";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  filterMinutesTasks,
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
  MINUTES_DECISIONS_SHOWN,
  MINUTES_PEOPLE_SHOWN,
  MINUTES_PERSON_STATUS,
  MINUTES_TASKS_SHOWN,
  minutesDecisionsCut,
  minutesPreviewCuts,
  MINUTES_PAGE_COPY,
  MINUTES_TAB_COPY,
  MINUTES_YOURS_STATUS,
  eventWebHref,
  type MinutesPart,
  type MinutesTab,
} from "@repo/validation";
import { newEventOnPath, taskPagePath } from "../tasks/task-paths";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { TaskCircle } from "../ui/day-list";
import { Face, FaceStack } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { FilterButton } from "../ui/pane-header";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice, Tabs } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";

/**
 * A posted meeting's tabs on its event page (cutover 3B2 and 3B3, #7280 and
 * #7286; R7Meeting, R7Notes, R3EventPast, R7Phones 4): Summary, what is the
 * member's and what happened; Notes, the record; Tasks, every task the
 * meeting made; People, who came. What each tab holds, in its order and its
 * words, is `useEventMinutes` (`@repo/hooks/event-minutes`), which the
 * phone's `apps/mobile/frapp/events/minutes-tabs.tsx` draws too.
 *
 * A Notes row opens its part on its own page (3B4, `minutes-part.tsx`).
 * People's Edit attendance opens `?attend=1` over the page (3A7).
 */
export function MinutesTabs({
  minutes,
  people,
  peopleWaiting,
  tab,
  onTab,
  onOpenPart,
  onAttend,
}: {
  minutes: PostedMinutes;
  /** `null` where the chapter shows readers no attendance: no People tab. */
  people: MinutesPeople | null;
  /** What People draws while the taker's roster is on its way, or failed. */
  peopleWaiting: ReactNode;
  tab: MinutesTab;
  onTab: (tab: MinutesTab) => void;
  onOpenPart: (part: MinutesPart) => void;
  onAttend: () => void;
}) {
  const content = {
    summary: <MinutesSummary summary={minutes.summary} />,
    notes: <MinutesNotes notes={minutes.notes} onOpenPart={onOpenPart} />,
    tasks: <MinutesTasksTab tasks={minutes.tasks} />,
    people: people ? (
      <MinutesPeopleTab
        people={people}
        waiting={peopleWaiting}
        onAttend={onAttend}
      />
    ) : null,
  } satisfies Record<MinutesTab, ReactNode>;
  return (
    <Tabs<MinutesTab>
      label={MINUTES_PAGE_COPY.tabsLabel(minutes.meeting.event_name)}
      value={tab}
      onChange={onTab}
      tabs={minutesTabsShown(minutes.tabs, people).map((value) => ({
        value,
        label: MINUTES_TAB_COPY.tabs[value],
        content: content[value],
      }))}
    />
  );
}

/** The tabs drawn: People only where the chapter shows readers attendance. */
export function minutesTabsShown(
  tabs: readonly MinutesTab[],
  people: MinutesPeople | null,
): readonly MinutesTab[] {
  return people ? tabs : tabs.filter((tab) => tab !== "people");
}

/** Summary (R7Meeting): yours, In short, Coming up. */
/** No dates are read for the create check: only who may make an event. */
const NO_DATES: readonly { date: string; text: string }[] = [];

function MinutesSummary({ summary }: { summary: PostedMinutes["summary"] }) {
  const canAddEvents = useComingUpTracking(NO_DATES).canCreateEvents;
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
  const meta = row.eventId
    ? `${row.text} · ${MINUTES_PAGE_COPY.onTheCalendar}`
    : row.text;
  return (
    <Row
      title={row.day}
      meta={meta}
      href={row.eventId ? eventWebHref(row.eventId) : undefined}
      trailing={
        row.eventId ? (
          <ChevronRight aria-hidden="true" className="fr:size-icon fr:text-text-faint" />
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
            <PartRow key={row.part} row={row} onOpen={() => onOpenPart(row.part)} />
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
          <ChevronRight aria-hidden="true" className="fr:size-icon fr:text-text-faint" />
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
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set([0]));
  const [all, setAll] = useState(false);
  const cuts = minutesDecisionsCut(decisions.length);
  const shown = all || !cuts ? decisions : decisions.slice(0, MINUTES_DECISIONS_SHOWN);
  const toggle = (index: number) =>
    setOpened((now) => {
      const next = new Set(now);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={MINUTES_PAGE_COPY.decisions}
        count={decisions.length}
      />
      <Group>
        {shown.map((decision, index) => (
          <DecisionRow
            key={index}
            decision={decision}
            open={opened.has(index)}
            onToggle={() => toggle(index)}
          />
        ))}
        {cuts ? (
          <div className="fr:border-t fr:border-line fr:px-control-inset fr:py-3">
            <LinkButton onClick={() => setAll(!all)}>
              {all
                ? MINUTES_PAGE_COPY.showFewer
                : MINUTES_PAGE_COPY.showAll(decisions.length)}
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
  const Chevron = open ? ChevronUp : ChevronDown;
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
        <Chevron aria-hidden="true" className="fr:size-icon fr:shrink-0 fr:text-text-faint" />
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
function MinutesTasksTab({ tasks }: { tasks: PostedMinutes["tasks"] }) {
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
  const shown = filterMinutesTasks(tasks, filter);
  const filterButton =
    tasks.mine > 0 ? (
      <FilterButton count={filter === "mine" ? 1 : 0}>
        <Choice<MinutesTasksFilter>
          label={copy.whose}
          options={[
            { value: "all", label: copy.everyones, count: tasks.total },
            { value: "mine", label: copy.mine, count: tasks.mine },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </FilterButton>
    ) : undefined;
  const sections = [
    {
      key: "open",
      title: copy.open,
      count:
        shown.overdue > 0
          ? `${shown.open.length} · ${copy.overdue(shown.overdue)}`
          : shown.open.length,
      rows: shown.open,
      // Open always heads the list while there is a Filter to hold.
      action: filterButton,
    },
    { key: "done", title: copy.done, count: shown.done.length, rows: shown.done },
    {
      key: "not-tasks",
      title: copy.notTasks,
      count: shown.notTasks.length,
      rows: shown.notTasks,
    },
  ];
  return (
    <>
      {filter === "mine" ? (
        <div className="fr:flex fr:items-center fr:justify-between fr:text-meta fr:text-text-muted">
          {copy.mineOnly}
          <LinkButton size="meta" onClick={() => setFilter("all")}>
            {MINUTES_PAGE_COPY.showAll(tasks.total)}
          </LinkButton>
        </div>
      ) : null}
      {tasks.total === 0 ? <EmptyLine>{copy.none}</EmptyLine> : null}
      {sections.map((section) =>
        section.rows.length > 0 || section.action ? (
          <CutSection
            key={`${section.key}-${filter}`}
            title={section.title}
            count={section.count}
            action={section.action}
            rows={section.rows}
            shown={MINUTES_TASKS_SHOWN}
            render={(row) => <TaskRow key={row.index} row={row} />}
          />
        ) : null,
      )}
    </>
  );
}

/**
 * A section of rows that shows its first few, then Show all (the minutes'
 * preview rule, `minutesPreviewCuts`): Tasks' and People's sections.
 */
function CutSection<T>({
  title,
  count,
  action,
  rows,
  shown,
  render,
}: {
  title: string;
  count: ReactNode;
  action?: ReactNode;
  rows: readonly T[];
  shown: number;
  render: (row: T) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const cuts = minutesPreviewCuts(rows.length, shown);
  const visible = all || !cuts ? rows : rows.slice(0, shown);
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader title={title} count={count} action={action} />
      {rows.length > 0 ? (
        <Group>
          {visible.map(render)}
          {cuts ? (
            <div className="fr:border-t fr:border-line fr:px-control-inset fr:py-3">
              <LinkButton onClick={() => setAll(!all)}>
                {all
                  ? MINUTES_PAGE_COPY.showFewer
                  : MINUTES_PAGE_COPY.showAll(rows.length)}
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
 * it. It opens its task only for a reader the marks give the task's id
 * (`tasks:manage`): a member's own row can't open its task yet (#6449).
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
      href={row.taskId ? taskPagePath(row.taskId) : undefined}
      trailing={
        row.faces.length > 0 ? (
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
 * People (R7Phones 4): Didn't come, then Came, each symbol the way they were
 * marked; eight show, then Show all. Whoever takes attendance gets "9 of 11
 * came" and Edit attendance at the foot. While the taker's roster is on its
 * way, or failed, the page's own People list stands in, with its skeleton
 * and its retry.
 */
function MinutesPeopleTab({
  people,
  waiting,
  onAttend,
}: {
  people: MinutesPeople;
  waiting: ReactNode;
  onAttend: () => void;
}) {
  const { avatarTintFor } = useMemberDisplayNames();
  if (people.status === "waiting") return waiting;
  const copy = MINUTES_PAGE_COPY.people;
  const sections = [
    { key: "missed", title: copy.didntCome, rows: people.missed },
    { key: "came", title: copy.came, rows: people.came },
  ];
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
      {people.edit ? (
        <section
          aria-label={people.edit.action}
          className="fr:flex fr:items-center fr:gap-4 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3"
        >
          <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-body fr:font-semibold fr:text-text">
            {people.edit.came}
          </p>
          <Button variant="main" onClick={onAttend}>
            {people.edit.action}
          </Button>
        </section>
      ) : null}
    </>
  );
}
