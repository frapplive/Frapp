"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useMemberDisplayNames } from "@repo/hooks";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import {
  findTakeAttendanceNames,
  TAKE_ATTENDANCE_MARKS,
  TAKE_ATTENDANCE_WORDS,
  useTakeAttendancePage,
  type TakeAttendanceFilter,
  type TakeAttendanceMark,
  type TakeAttendancePage,
  type TakeAttendancePerson,
} from "@repo/hooks/take-attendance-page";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { closeAddress, replaceAddress } from "@/lib/address/address";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice, type SegmentOption } from "../ui/segments";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { toast } from "../ui/toast";
import { EventPage } from "./event-page";

const ATTEND_PARAM = WEB_ADDRESS_PARAMS.events.attend;

type Ready = Extract<TakeAttendancePage, { status: "ready" }>;

/** Here holds green, Late amber, Excused the plain grey (R3Attend). */
const MARK_TONES = {
  PRESENT: "ok",
  LATE: "warn",
  EXCUSED: "plain",
} as const satisfies Record<TakeAttendanceMark, SegmentOption<string>["tone"]>;

/**
 * Take / Edit attendance in the new look (3A7, #7006; R3Attend,
 * R15Calendar's "finding a name"), at `/events?event=<id>&attend=1`, over
 * the event's page in the same pane. The organizer goes down the list and
 * gives each person Here, Late or Excused; a tap on the held one clears it.
 * One list in the chapter's fraternal order (#6526, #6529), each row led by
 * its place, under Everyone | Not marked and Mark all N here; a mark
 * changes its row in place. Find a name or number searches everyone. What
 * it says, and in which order, is `useTakeAttendancePage`
 * (`@repo/hooks/take-attendance-page`), which the phone reads too.
 *
 * Someone who doesn't take the event's attendance, or arrives before
 * check-in opens, gets the event's page and the mark leaves the address.
 */
export function TakeAttendance({ eventId }: { eventId: string }) {
  const page = useTakeAttendancePage(eventId, (line) => toast({ line }));
  const closed = page.status === "closed";
  useEffect(() => {
    if (closed) replaceAddress({ [ATTEND_PARAM]: null });
  }, [closed]);
  if (closed) return <EventPage eventId={eventId} />;
  return <TakeAttendancePane page={page} />;
}

function TakeAttendancePane({
  page,
}: {
  page: Exclude<TakeAttendancePage, { status: "closed" }>;
}) {
  const router = useRouter();
  const calendar = shellPage(PLACE_PATHS.calendar);
  const back = () => closeAddress([ATTEND_PARAM]);
  const ready = page.status === "ready" ? page : null;
  return (
    <Pane>
      <PaneHeader
        title={ready?.title ?? TAKE_ATTENDANCE_WORDS.take}
        back={{
          to: ready?.event.name ?? calendar.title,
          onBack: back,
        }}
        action={
          <Button variant="main" onClick={back}>
            {TAKE_ATTENDANCE_WORDS.done}
          </Button>
        }
        onClose={calendar.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody>
        <TakeAttendanceBody page={page} />
      </PaneBody>
    </Pane>
  );
}

function TakeAttendanceBody({
  page,
}: {
  page: Exclude<TakeAttendancePage, { status: "closed" }>;
}) {
  switch (page.status) {
    case "loading":
      return (
        <Skeleton label={TAKE_ATTENDANCE_WORDS.loading}>
          <SkeletonLine />
          <SkeletonLine />
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </Skeleton>
      );
    case "gone":
      return (
<EmptyLine>{EVENT_PAGE_WORDS.gone}</EmptyLine>
      );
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
 * The head, Find a name or number, then Everyone | Not marked with Mark all
 * N here, and the one list (or what was found). Rows never move on a mark.
 */
function RollCall({ page }: { page: Ready }) {
  const [query, setQuery] = useState("");
  const { list } = page;
  const found = findTakeAttendanceNames(list, query);
  const filters = [
    {
      value: "everyone",
      label: TAKE_ATTENDANCE_WORDS.everyone,
      count: list.total,
    },
    {
      value: "not_marked",
      label: TAKE_ATTENDANCE_WORDS.notMarked,
      count: list.notMarked,
    },
  ] as const;
  return (
    <>
      <div className="fr:flex fr:flex-col fr:gap-1">
        <p className="fr:m-0 fr:text-label fr:text-text-muted">
          {page.title}
        </p>
        <p aria-hidden="true" className="fr:m-0 fr:text-display fr:text-text">
          {page.event.name}
        </p>
        {page.when ? (
          <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
            {page.when}
          </p>
        ) : null}
        <p className="fr:m-0 fr:text-label fr:text-text-muted" aria-live="polite">
          {list.tally}
        </p>
      </div>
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
                {list.markAllIds.length > 0 ? (
                  <LinkButton
                    onClick={page.markAllHere}
                    disabled={page.markingAll}
                  >
                    {TAKE_ATTENDANCE_WORDS.markAll(list.markAllIds.length)}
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
  const options = TAKE_ATTENDANCE_MARKS.map((mark) => ({
    value: mark,
    label: TAKE_ATTENDANCE_WORDS.marks[mark],
    tone: MARK_TONES[mark],
    // Someone the event no longer invites keeps only the clear.
    disabled: !person.invited && person.mark !== mark,
  }));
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
          <span
            className={cn(person.line.tone === "warn" && "fr:text-warn")}
          >
            {person.line.text}
          </span>
        ) : undefined
      }
      trailing={
        <Choice<TakeAttendanceMark>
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
