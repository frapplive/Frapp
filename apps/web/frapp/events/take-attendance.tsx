"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useMemberDisplayNames } from "@repo/hooks";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import {
  findTakeAttendanceNames,
  TAKE_ATTENDANCE_MARKS,
  TAKE_ATTENDANCE_SHOWN,
  TAKE_ATTENDANCE_WORDS,
  useTakeAttendancePage,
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
 * Not marked comes first with Mark all N here, then Marked; Find a name
 * reads one list across both. What it says, and in which order (the
 * chapter's fraternal order, #6526), is `useTakeAttendancePage`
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

/** The head, Find a name, and the two groups (or what was found). */
function RollCall({ page }: { page: Ready }) {
  const [query, setQuery] = useState("");
  const found = findTakeAttendanceNames(page.groups, query);
  const { groups } = page;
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
          {groups.tally}
        </p>
      </div>
      {groups.total === 0 ? (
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
                title={TAKE_ATTENDANCE_WORDS.matches(found.length, groups.total)}
              />
              {found.length === 0 ? (
                <EmptyLine>{TAKE_ATTENDANCE_WORDS.noMatches}</EmptyLine>
              ) : (
                <Group>
                  {found.map((person) => (
                    <MarkRow key={person.userId} person={person} page={page} />
                  ))}
                </Group>
              )}
            </section>
          ) : (
            <>
              <MarkGroup
                title={TAKE_ATTENDANCE_WORDS.notMarked}
                people={groups.notMarked}
                page={page}
                empty={TAKE_ATTENDANCE_WORDS.allMarked}
                action={
                  groups.markAllIds.length > 0 ? (
                    <LinkButton
                      onClick={page.markAllHere}
                      disabled={page.markingAll}
                    >
                      {TAKE_ATTENDANCE_WORDS.markAll(groups.markAllIds.length)}
                    </LinkButton>
                  ) : undefined
                }
              />
              <MarkGroup
                title={TAKE_ATTENDANCE_WORDS.marked}
                people={groups.marked}
                page={page}
                empty={TAKE_ATTENDANCE_WORDS.noneMarked}
              />
            </>
          )}
        </>
      )}
    </>
  );
}

/** One group: its header and count, its first rows, then Show all N. */
function MarkGroup({
  title,
  people,
  page,
  empty,
  action,
}: {
  title: string;
  people: TakeAttendancePerson[];
  page: Ready;
  empty: string;
  action?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const shown = open ? people : people.slice(0, TAKE_ATTENDANCE_SHOWN);
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader title={title} count={people.length} action={action} />
      {people.length === 0 ? (
        <EmptyLine>{empty}</EmptyLine>
      ) : (
        <Group>
          {shown.map((person) => (
            <MarkRow key={person.userId} person={person} page={page} />
          ))}
          {people.length > TAKE_ATTENDANCE_SHOWN ? (
            <div className="fr:border-t fr:border-line fr:px-control-inset fr:py-3">
              <LinkButton onClick={() => setOpen(!open)}>
                {open
                  ? TAKE_ATTENDANCE_WORDS.showFewer
                  : TAKE_ATTENDANCE_WORDS.showAll(people.length)}
              </LinkButton>
            </div>
          ) : null}
        </Group>
      )}
    </section>
  );
}

/** A person: face, name, the quiet line, and Here · Late · Excused. */
function MarkRow({
  person,
  page,
}: {
  person: TakeAttendancePerson;
  page: Ready;
}) {
  const { avatarTintFor } = useMemberDisplayNames();
  const options = TAKE_ATTENDANCE_MARKS.map((mark) => ({
    value: mark,
    label: TAKE_ATTENDANCE_WORDS.marks[mark],
    tone: MARK_TONES[mark],
    // Someone the event no longer invites keeps only the clear.
    disabled: !person.invited && person.mark !== mark,
  }));
  return (
    <Row
      // A narrow pane puts the three choices under the name, rather than
      // squeezing the name away (the choices wrap once the name has less than 4rem).
      className="fr:flex-wrap fr:gap-y-2 fr:[&>div:nth-child(2)]:basis-16"
      lead={
        <Face
          name={person.fullName}
          src={person.avatarUrl}
          tint={avatarTintFor(person.userId)}
        />
      }
      title={person.name}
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
