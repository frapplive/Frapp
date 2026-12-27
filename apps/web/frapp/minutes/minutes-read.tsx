"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { handEventFormPrefill } from "@repo/chat-core/event-form";
import type {
  MinutesComingUpRow,
  MinutesPartRow,
  PostedMinutes,
} from "@repo/hooks/event-minutes";
import { useYoursBoxes } from "@repo/hooks/minutes-page";
import { Decision } from "@repo/ui/web/decision";
import { Point, Points } from "@repo/ui/web/points";
import {
  MINUTES_DECISIONS_SHOWN,
  MINUTES_HEADINGS,
  MINUTES_PAGE_COPY,
  eventWebHref,
  type MinutesPart,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { newEventOnPath, taskPagePath } from "../tasks/task-paths";
import { MeetingStack, PressedMeeting } from "../ui/day-ticket";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { Symbol } from "@repo/ui/web/symbol";
import { PressedTask, TaskStack } from "../ui/task-card";
import { tellNoticeAs } from "../ui/toast";
import { CutSection } from "./cut-section";
import { MinutesColumns } from "./minutes-columns";

const notify = tellNoticeAs("minutes: line");
const LINES_CLASS = "fr:flex fr:flex-col fr:gap-4";

/**
 * What happened at a meeting, on its page: In short, the reader's own tasks,
 * what is coming up, and what was decided. The rest of the record opens from
 * the rows under it (`MinutesRows`). The phone's `MinutesRead`
 * (`apps/mobile/frapp/minutes/minutes-read.tsx`).
 */
export function MinutesRead({
  minutes: { inShort, yours, comingUp, canAdd, decisions, tabled },
}: {
  minutes: PostedMinutes;
}) {
  const { hold } = usePaidWriteHold();
  const boxOf = useYoursBoxes(yours, notify, hold !== null);
  const decided =
    decisions.length > 0 ? (
      <CutSection
        title={MINUTES_HEADINGS.decided}
        count={decisions.length}
        rows={decisions}
        shown={MINUTES_DECISIONS_SHOWN}
      >
        {(shown) => (
          <div className={LINES_CLASS}>
            {shown.map((decision, index) => (
              <Decision key={index} {...decision} />
            ))}
          </div>
        )}
      </CutSection>
    ) : null;
  const waiting =
    tabled.length > 0 ? (
      <MinutesSection title={MINUTES_HEADINGS.tabled} count={tabled.length}>
        <div className={LINES_CLASS}>
          {tabled.map((item, index) => (
            <Decision
              key={index}
              outcome="tabled"
              title={item.text}
              text={item.from}
            />
          ))}
        </div>
      </MinutesSection>
    ) : null;
  return (
    <MinutesColumns
      first={
        inShort ? (
          <MinutesSection title={inShort.heading}>
            <Points>
              {inShort.lines.map((line, index) => (
                <Point key={index} words={line} />
              ))}
            </Points>
          </MinutesSection>
        ) : null
      }
      side={
        yours.length > 0 || comingUp.length > 0 ? (
          <>
            {yours.length > 0 ? (
              <MinutesSection
                title={MINUTES_HEADINGS.yours}
                count={yours.length}
              >
                <TaskStack>
                  {yours.map((row) => (
                    <PressedTask
                      key={row.index}
                      track="minutes: your task"
                      title={row.title}
                      line={row.line ?? undefined}
                      late={row.status === "overdue"}
                      box={boxOf(row)}
                      href={row.taskId ? taskPagePath(row.taskId) : undefined}
                    />
                  ))}
                </TaskStack>
              </MinutesSection>
            ) : null}
            <ComingUp rows={comingUp} canAdd={canAdd} />
          </>
        ) : null
      }
      rest={
        decided || waiting ? (
          <>
            {decided}
            {waiting}
          </>
        ) : null
      }
    />
  );
}

/** One part of the minutes, under its name. */
export function MinutesSection({
  title,
  count,
  countTone,
  children,
}: {
  title: string;
  count?: string | number;
  countTone?: "warn";
  children: ReactNode;
}) {
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        size="title"
        title={title}
        count={count}
        countTone={countTone}
      />
      {children}
    </section>
  );
}

/**
 * The days a meeting named, as tickets. One on the calendar opens its event;
 * one that isn't has Add, for whoever may make an event.
 */
export function ComingUp({
  rows,
  canAdd = false,
}: {
  rows: readonly MinutesComingUpRow[];
  canAdd?: boolean;
}) {
  const router = useRouter();
  if (rows.length === 0) return null;
  const add = ({ title, date }: MinutesComingUpRow) => {
    handEventFormPrefill({ name: title, date });
    router.push(newEventOnPath(date));
  };
  return (
    <MinutesSection title={MINUTES_HEADINGS.comingUp} count={rows.length}>
      <MeetingStack>
        {rows.map((row, index) => (
          <PressedMeeting
            key={`${row.date}-${index}`}
            track="minutes: coming up"
            title={row.title}
            named={row.title}
            label={[row.title, row.line].filter(Boolean).join(", ")}
            day={row.day}
            line={row.line ?? undefined}
            color={row.color}
            take={
              canAdd && !row.eventId
                ? {
                    word: MINUTES_PAGE_COPY.add,
                    label: MINUTES_PAGE_COPY.addLabel(row.title),
                    track: "minutes: add to calendar",
                    unmet: null,
                    pending: false,
                    onPress: () => add(row),
                  }
                : null
            }
            quiet
            href={row.eventId ? eventWebHref(row.eventId) : undefined}
          />
        ))}
      </MeetingStack>
    </MinutesSection>
  );
}

/** The rest of the record, a row each, which opens on a page of its own. */
export function MinutesRows({
  rows,
  onOpen,
}: {
  rows: readonly MinutesPartRow[];
  onOpen: (part: MinutesPart) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <Group>
      {rows.map(({ part, label, count }) => (
        <Row
          key={part}
          track="minutes: open part"
          title={label}
          onOpen={() => onOpen(part)}
          trailing={
            <>
              {count ? (
                <span className="fr:text-label fr:text-text-muted fr:tabular-nums">
                  {count}
                </span>
              ) : null}
              <Symbol
                name="open"
                size="regular"
                className="fr:text-text-faint"
              />
            </>
          }
        />
      ))}
    </Group>
  );
}
