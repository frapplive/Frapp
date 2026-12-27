"use client";

import { useMemberDisplayNames } from "@repo/hooks";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import {
  TAKE_ATTENDANCE_WORDS,
  useTakeAttendancePage,
  type TakeAttendanceFilter,
  type TakeAttendanceMark,
  type TakeAttendancePage,
  type TakeAttendancePerson,
} from "@repo/hooks/take-attendance-page";
import { studyHoursAddress } from "@repo/hooks/points-tools";
import {
  STUDY_MARKING_WORDS,
  studyMarkingGroups,
  studyMarkingLine,
  studyMarkMenu,
  studyStanding,
  type StudyMarking,
} from "@repo/hooks/study-marking";
import {
  takeAttendanceFilters,
  takeAttendanceMarkAllLabel,
  takeAttendanceMarkOptions,
  useTakeAttendanceFind,
} from "@repo/hooks/take-attendance-view";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { Face } from "@repo/ui/web/face";
import { SearchField } from "@repo/ui/web/field";
import { Menu, type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { Choice } from "../ui/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import {
  Skeleton,
  SkeletonControl,
  SkeletonRow,
  SkeletonWords,
} from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { tellAs } from "../ui/toast";

const tell = tellAs("take-attendance: line");

type Ready = Extract<TakeAttendancePage, { status: "ready" }>;

/**
 * Attendance marking in the new look, inside the event's People tab (3A7,
 * #7006; R3Attend, R15Calendar's "finding a name"; merged into People by
 * Paul, 2026-12-14: "merge Take attendance with People"). The organizer
 * goes down the list and gives each person Here, Late or Excused; a tap on
 * the held one clears it. One list in the chapter's fraternal order (#6526,
 * #6529), each row led by its place, under Everyone | Unmarked and Mark
 * all N here; a mark changes its row in place. Find a name or number
 * searches everyone. What it says, and in which order, is
 * `useTakeAttendancePage` (`@repo/hooks/take-attendance-page`), which the
 * phone reads too.
 *
 * At an event that counts study hours (#8758) a row is one press, Here,
 * which gives the whole session, then the hours it gave, which open a menu
 * to change them or take them back (`study-marking.ts`). Whoever owes hours
 * that week comes first, for a host who manages study hours.
 */
export function AttendanceMarking({ eventId }: { eventId: string }) {
  const page = useTakeAttendancePage(eventId, tell);
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <TakeAttendanceBody page={page} />
    </div>
  );
}

function TakeAttendanceBody({ page }: { page: TakeAttendancePage }) {
  switch (page.status) {
    case "loading":
      return (
        <Skeleton label={TAKE_ATTENDANCE_WORDS.loading}>
          <div className="fr:flex fr:flex-col fr:gap-4">
            <SkeletonWords size="label" width="medium" />
            <SkeletonControl size="base" />
            <div className="fr:flex fr:flex-col fr:gap-2">
              <SkeletonControl size="small" width="half" />
              <Group>
                <SkeletonRow />
                <SkeletonRow width="short" />
                <SkeletonRow />
                <SkeletonRow width="long" />
                <SkeletonRow />
                <SkeletonRow width="short" />
              </Group>
            </div>
          </div>
        </Skeleton>
      );
    case "gone":
      return <EmptyLine line={EVENT_PAGE_WORDS.gone} />;
    case "closed":
      return <EmptyLine line={TAKE_ATTENDANCE_WORDS.closed[page.reason]} />;
    case "error":
      return (
        <ErrorCard
          title={TAKE_ATTENDANCE_WORDS.cantLoad}
          error={page.error}
          retrying={page.retrying}
          onRetry={page.retry}
        />
      );
    default:
      return <RollCall page={page} />;
  }
}

/**
 * The tally, Find a name or number, then Everyone | Unmarked with Mark all
 * N here, and the one list (or what was found). Rows never move on a mark.
 * A study event has no tally and no Mark all: the switch counts who is here.
 */
function RollCall({ page }: { page: Ready }) {
  const { list, study } = page;
  const { query, setQuery, found } = useTakeAttendanceFind(list);
  const filters = takeAttendanceFilters(list, study);
  const markAll = study ? null : takeAttendanceMarkAllLabel(list);
  return (
    <>
      {study ? null : (
        <p
          className="fr:m-0 fr:text-label fr:text-text-muted"
          aria-live="polite"
        >
          {list.tally}
        </p>
      )}
      {list.total === 0 ? (
        <EmptyLine line={TAKE_ATTENDANCE_WORDS.nobody} />
      ) : (
        <>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={TAKE_ATTENDANCE_WORDS.find}
            label={TAKE_ATTENDANCE_WORDS.find}
          />
          {found ? (
            <section className="fr:flex fr:flex-col fr:gap-2">
              <SectionHeader
                title={TAKE_ATTENDANCE_WORDS.matches(found.length, list.total)}
              />
              {found.length === 0 ? (
                <EmptyLine line={TAKE_ATTENDANCE_WORDS.noMatches} />
              ) : (
                <MarkList people={found} page={page} />
              )}
            </section>
          ) : (
            <section className="fr:flex fr:flex-col fr:gap-2">
              <div className="fr:flex fr:flex-wrap fr:items-center fr:justify-between fr:gap-3">
                <Choice<TakeAttendanceFilter>
                  label={TAKE_ATTENDANCE_WORDS.filter}
                  options={filters}
                  value={page.filter}
                  onChange={page.setFilter}
                />
                {markAll ? (
                  <LinkButton
                    label={markAll}
                    track="take-attendance: mark all"
                    onClick={page.markAllHere}
                    disabled={page.markingAll}
                  />
                ) : null}
              </div>
              {page.shown.length === 0 ? (
                <EmptyLine
                  line={
                    study
                      ? STUDY_MARKING_WORDS.nobodyHere
                      : TAKE_ATTENDANCE_WORDS.allMarked
                  }
                />
              ) : study ? (
                <StudyGroups page={page} study={study} />
              ) : (
                <MarkList people={page.shown} page={page} />
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}

/** Who owes hours that week, then everyone else, each under its heading. */
function StudyGroups({ page, study }: { page: Ready; study: StudyMarking }) {
  const router = useRouter();
  const groups = studyMarkingGroups(page.shown, study);
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {groups.map((group) => (
        <section key={group.key}>
          {group.title ? (
            <SectionHeader
              title={group.title}
              count={group.people.length}
              action={
                // The page opens on this week, so an earlier one isn't linked.
                group.key === "owe" && study.thisWeek ? (
                  <LinkButton
                    label={STUDY_MARKING_WORDS.seeWeek}
                    onClick={() => router.push(studyHoursAddress())}
                  />
                ) : undefined
              }
            />
          ) : null}
          <MarkList
            people={group.people}
            page={page}
            label={group.title ?? undefined}
          />
        </section>
      ))}
    </div>
  );
}

/** The rows, in the list's order; each leads with its place when numbered. */
function MarkList({
  people,
  page,
  label,
}: {
  people: TakeAttendancePerson[];
  page: Ready;
  label?: string;
}) {
  return (
    <Group aria-label={label}>
      {people.map((person) => (
        <MarkRow
          key={person.userId}
          person={person}
          page={page}
          numbered={page.list.numbered}
        />
      ))}
    </Group>
  );
}

/**
 * A person: face, name, the quiet line, and Here · Late · Excused, or at a
 * study event the one press, Here, and then their hours.
 */
function MarkRow({
  person,
  page,
  numbered,
}: {
  person: TakeAttendancePerson;
  page: Ready;
  numbered: boolean;
}) {
  const { avatarTintFor } = useMemberDisplayNames();
  const { study } = page;
  const line = study ? studyMarkingLine(person, study) : person.line;
  const face = (
    <Face
      name={person.fullName}
      src={person.avatarUrl}
      tint={avatarTintFor(person.userId)}
    />
  );
  return (
    <Row
      // A narrow pane puts the three choices under the name, rather than
      // squeezing the name away (the choices wrap once the name has less than 4rem).
      className="fr:flex-wrap fr:gap-y-2 fr:[&>div:nth-child(2)]:basis-16"
      // "8 of 10 hours by Saturday, January 9" is two lines in the side pane.
      wrap={study !== null}
      lead={
        numbered ? (
          <span className="fr:flex fr:items-center fr:gap-3">
            <span
              aria-hidden="true"
              className="fr:min-w-control-small fr:text-right fr:text-meta fr:text-text-muted fr:tabular-nums"
            >
              {person.place ?? ""}
            </span>
            {face}
          </span>
        ) : (
          face
        )
      }
      title={
        <>
          {person.name}
          {person.place !== null ? (
            <span className="fr:sr-only">
              , {TAKE_ATTENDANCE_WORDS.place(person.place)}
            </span>
          ) : null}
        </>
      }
      meta={
        line ? (
          <span className={cn(line.tone === "warn" && "fr:text-warn")}>
            {line.text}
          </span>
        ) : undefined
      }
      trailing={
        study ? (
          <StudyMark person={person} study={study} give={page.give} />
        ) : (
          <Choice<TakeAttendanceMark>
            track="take-attendance: mark of"
            label={TAKE_ATTENDANCE_WORDS.markOf(person.fullName)}
            options={takeAttendanceMarkOptions(person)}
            value={person.mark}
            onChange={(mark) => page.tap(person.userId, mark)}
            clearable
          />
        )
      }
    />
  );
}

/**
 * Here, or what stands beside the name: the hours they were given, in green,
 * or a mark that gave none. Pressing it opens the amounts and Not here.
 */
function StudyMark({
  person,
  study,
  give,
}: {
  person: TakeAttendancePerson;
  study: StudyMarking;
  give: Ready["give"];
}) {
  const standing = studyStanding(person);
  // One press swaps Here for the menu's button, and Not here swaps it back,
  // so the control under the keyboard goes. Focus moves to the one that took
  // its place, unless the person has already gone somewhere else.
  const root = useRef<HTMLSpanElement>(null);
  const pressed = useRef(false);
  const marked = standing !== null;
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    const { activeElement, body } = document;
    if (activeElement && activeElement !== body) return;
    root.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [marked]);
  const send = (minutes: number | null) => {
    pressed.current = true;
    give(person.userId, minutes);
  };
  return (
    <span ref={root} className="fr:contents">
      {standing ? (
        <StudyMarkMenu
          person={person}
          study={study}
          standing={standing}
          give={send}
        />
      ) : (
        <Button
          label={STUDY_MARKING_WORDS.here}
          size="small"
          track="Study session: here"
          says={STUDY_MARKING_WORDS.hereFor(person.fullName)}
          disabled={!person.invited}
          onClick={() => send(study.minutes)}
        />
      )}
    </span>
  );
}

function StudyMarkMenu({
  person,
  study,
  standing,
  give,
}: {
  person: TakeAttendancePerson;
  study: StudyMarking;
  standing: NonNullable<ReturnType<typeof studyStanding>>;
  give: (minutes: number | null) => void;
}) {
  const amounts = studyMarkMenu(study, person);
  const entries: MenuEntry[] = [
    ...amounts.map((choice): MenuEntry => ({
      label: choice.label,
      track: "Study session: change hours",
      icon: <Symbol name="time" />,
      checked: choice.checked,
      onSelect: () => give(choice.minutes),
    })),
    ...(amounts.length > 0 ? (["separator"] as const) : []),
    {
      label: STUDY_MARKING_WORDS.notHere,
      icon: <Symbol name="absent" />,
      onSelect: () => give(null),
    },
  ];
  const label = STUDY_MARKING_WORDS.lengthFor(person.fullName, standing.text);
  return (
    <Menu
      label={label}
      entries={entries}
      trigger={
        <Button
          label={standing.text}
          opensMenu
          size="small"
          variant={standing.hours ? "quietOk" : "quiet"}
          track="Study session: hours"
          says={label}
        />
      }
    />
  );
}
