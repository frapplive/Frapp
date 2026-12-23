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
import {
  takeAttendanceFilters,
  takeAttendanceMarkAllLabel,
  takeAttendanceMarkOptions,
  useTakeAttendanceFind,
} from "@repo/hooks/take-attendance-view";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice } from "../ui/segments";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonControl,
  SkeletonRow,
  SkeletonWords,
} from "../ui/states";
import { tellAs } from "../ui/toast";

const tell = tellAs("take-attendance: line");

type Ready = Extract<TakeAttendancePage, { status: "ready" }>;

/**
 * Attendance marking in the new look, inside the event's People tab (3A7,
 * #7006; R3Attend, R15Calendar's "finding a name"; merged into People by
 * Paul, 2026-12-14: "merge Take attendance with People"). The organizer
 * goes down the list and gives each person Here, Late or Excused; a tap on
 * the held one clears it. One list in the chapter's fraternal order (#6526,
 * #6529), each row led by its place, under Everyone | Not marked and Mark
 * all N here; a mark changes its row in place. Find a name or number
 * searches everyone. What it says, and in which order, is
 * `useTakeAttendancePage` (`@repo/hooks/take-attendance-page`), which the
 * phone reads too.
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
            <SkeletonControl className="fr:w-full" />
            <div className="fr:flex fr:flex-col fr:gap-2">
              <SkeletonControl size="small" className="fr:w-1/2" />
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
      return <EmptyLine>{EVENT_PAGE_WORDS.gone}</EmptyLine>;
    case "closed":
      return <EmptyLine>{TAKE_ATTENDANCE_WORDS.closed[page.reason]}</EmptyLine>;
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
 * The tally, Find a name or number, then Everyone | Not marked with Mark all
 * N here, and the one list (or what was found). Rows never move on a mark.
 */
function RollCall({ page }: { page: Ready }) {
  const { list } = page;
  const { query, setQuery, found } = useTakeAttendanceFind(list);
  const filters = takeAttendanceFilters(list);
  const markAll = takeAttendanceMarkAllLabel(list);
  return (
    <>
      <p className="fr:m-0 fr:text-label fr:text-text-muted" aria-live="polite">
        {list.tally}
      </p>
      {list.total === 0 ? (
        <EmptyLine>{TAKE_ATTENDANCE_WORDS.nobody}</EmptyLine>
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
                <EmptyLine>{TAKE_ATTENDANCE_WORDS.noMatches}</EmptyLine>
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
                    track="take-attendance: mark all"
                    onClick={page.markAllHere}
                    disabled={page.markingAll}
                  >
                    {markAll}
                  </LinkButton>
                ) : null}
              </div>
              {page.shown.length === 0 ? (
                <EmptyLine>{TAKE_ATTENDANCE_WORDS.allMarked}</EmptyLine>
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

/** The rows, in the list's order; each leads with its place when numbered. */
function MarkList({
  people,
  page,
}: {
  people: TakeAttendancePerson[];
  page: Ready;
}) {
  return (
    <Group>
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

/** A person: face, name, the quiet line, and Here · Late · Excused. */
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
  const options = takeAttendanceMarkOptions(person);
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
        person.line ? (
          <span className={cn(person.line.tone === "warn" && "fr:text-warn")}>
            {person.line.text}
          </span>
        ) : undefined
      }
      trailing={
        <Choice<TakeAttendanceMark>
          track="take-attendance: mark of"
          label={TAKE_ATTENDANCE_WORDS.markOf(person.fullName)}
          options={options}
          value={person.mark}
          onChange={(mark) => page.tap(person.userId, mark)}
          clearable
        />
      }
    />
  );
}
