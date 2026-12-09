"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { handEventFormPrefill } from "@repo/chat-core/event-form";
import { useComingUpTracking } from "@repo/hooks/coming-up-tracking";
import { ChevronDown, ChevronRight, ChevronUp } from "lucide-react";
import type {
  MinutesComingUpRow,
  MinutesDecisionRow,
  MinutesPartRow,
  MinutesYoursRow,
  PostedMinutes,
} from "@repo/hooks/event-minutes";
import {
  MINUTES_DECISIONS_SHOWN,
  minutesDecisionsCut,
  MINUTES_PAGE_COPY,
  MINUTES_TAB_COPY,
  MINUTES_YOURS_STATUS,
  eventWebHref,
  type MinutesPart,
  type MinutesTab,
} from "@repo/validation";
import { newEventOnPath, taskPagePath } from "../tasks/task-paths";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Tabs } from "../ui/segments";
import { StatusSymbol } from "../ui/status-symbol";

/**
 * A posted meeting's tabs on its event page (cutover 3B2, #7280; R7Meeting,
 * R7Notes): Summary, what is the member's and what happened; Notes, the
 * record. Tasks and People join with 3B3 (#7286). What each tab holds, in
 * its order and its words, is `useEventMinutes` (`@repo/hooks/event-minutes`),
 * which the phone's `apps/mobile/frapp/events/minutes-tabs.tsx` draws too.
 *
 * A Notes row opens its part on its own page (3B4, `minutes-part.tsx`).
 */
export function MinutesTabs({
  minutes,
  tab,
  onTab,
  onOpenPart,
}: {
  minutes: PostedMinutes;
  tab: MinutesTab;
  onTab: (tab: MinutesTab) => void;
  onOpenPart: (part: MinutesPart) => void;
}) {
  const content = {
    summary: <MinutesSummary summary={minutes.summary} />,
    notes: <MinutesNotes notes={minutes.notes} onOpenPart={onOpenPart} />,
    tasks: null,
    people: null,
  } satisfies Record<MinutesTab, ReactNode>;
  return (
    <Tabs<MinutesTab>
      label={MINUTES_PAGE_COPY.tabsLabel(minutes.meeting.event_name)}
      value={tab}
      onChange={onTab}
      tabs={minutes.tabs.map((value) => ({
        value,
        label: MINUTES_TAB_COPY.tabs[value],
        content: content[value],
      }))}
    />
  );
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
 * it became opened on its page in Calendar (3A8, #7007).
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
