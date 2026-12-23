"use client";

import {
  STUDY_HOURS_WORDS as WORDS,
  type StudyRow,
} from "@repo/hooks/study-hours";
import {
  useStudyClock,
  useTakeOffStudy,
  type useMyStudyPage,
} from "@repo/hooks/study-hours-page";
import { eventWebHref, moreLabel } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { ConfirmDialog } from "../tasks/task-dialogs";
import { Button } from "../ui/button";
import { EventDot } from "../ui/chip";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";
import { tellAs } from "../ui/toast";

const tell = tellAs("study-list: line");

/** What the list draws, held by the Hours page, whose switch counts it. */
export type MyStudyPage = ReturnType<typeof useMyStudyPage>;

/**
 * Your Hours page's Study list (#8758), the phone's in its order and words:
 * the solo timer, the next sessions a host marks you at, then this
 * semester's. The server keeps the timer's time, so the tab can be closed
 * while it runs, and it can be stopped from either app.
 */
export function StudyList({ page }: { page: MyStudyPage }) {
  const off = useTakeOffStudy({ tell });
  const { query, running, next, rows } = page;

  if (query.data === undefined) {
    return query.isError ? (
      <ErrorCard
        title={WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    ) : (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Skeleton>
    );
  }

  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {running ? (
        // Keyed by the session, so a new one starts its own clock.
        <RunningTimer
          key={running.id}
          startedAt={running.started_at}
          page={page}
        />
      ) : page.canStart ? (
        <StartTimer page={page} />
      ) : null}

      {next.length > 0 ? (
        <section>
          <SectionHeader title={WORDS.next} />
          <Group aria-label={WORDS.next}>
            {next.map((session) => (
              <Row
                key={session.id}
                track="Next study session"
                lead={
                  session.color ? <EventDot type={session.color} /> : undefined
                }
                title={session.when}
                meta={session.place}
                href={eventWebHref(session.id)}
                trailing={
                  <S.open
                    aria-hidden="true"
                    className="fr:size-icon-small fr:text-text-faint"
                  />
                }
              />
            ))}
          </Group>
        </section>
      ) : null}

      <section>
        <SectionHeader
          title={WORDS.semester}
          count={rows.length > 0 ? rows.length : undefined}
        />
        {rows.length === 0 ? (
          <EmptyLine>{WORDS.none}</EmptyLine>
        ) : (
          <Group aria-label={WORDS.semester}>
            {rows.map((row) => (
              <SessionRow key={row.id} row={row} onTakeOff={off.ask} />
            ))}
          </Group>
        )}
      </section>
      <TakeOffStudyDialog off={off} />
    </div>
  );
}

/**
 * One session of this semester's. Your own time is yours to take off, from
 * its ⋯, unless it earned points under the old timer; a host's mark is
 * theirs, so its row opens the event instead.
 */
function SessionRow({
  row,
  onTakeOff,
}: {
  row: StudyRow;
  onTakeOff: (row: StudyRow) => void;
}) {
  const label = moreLabel(row.title);
  const entries: MenuEntry[] = row.removable
    ? [
        {
          label: WORDS.takeOffThese(row.length),
          track: WORDS.takeOff,
          icon: <S.delete />,
          danger: true,
          onSelect: () => onTakeOff(row),
        },
      ]
    : [];
  return (
    <Row
      track="Study session"
      wrap
      title={row.title}
      meta={row.meta}
      label={row.eventId ? row.spoken : undefined}
      href={row.eventId ? eventWebHref(row.eventId) : undefined}
      menu={entries}
      menuLabel={label}
      trailing={
        <>
          <span className="fr:text-label fr:text-text-muted">{row.length}</span>
          {row.eventId ? (
            // As wide as the ⋯ of the rows beside it, so the lengths line up.
            <span className="fr:pointer-events-none fr:grid fr:size-control-small fr:place-items-center">
              <S.open
                aria-hidden="true"
                className="fr:size-icon-small fr:text-text-faint"
              />
            </span>
          ) : (
            <SessionMore label={label} entries={entries} />
          )}
        </>
      }
    />
  );
}

/** A session's ⋯, or its room when nothing can be done, so lengths line up. */
export function SessionMore({
  label,
  entries,
}: {
  label: string;
  entries: MenuEntry[];
}) {
  return entries.length > 0 ? (
    <MoreMenu size="small" label={label} entries={entries} />
  ) : (
    <span aria-hidden="true" className="fr:size-control-small" />
  );
}

/** Asks before solo time comes off: the member's own, or the chair's. */
export function TakeOffStudyDialog({
  off,
}: {
  off: ReturnType<typeof useTakeOffStudy>;
}) {
  return (
    <ConfirmDialog
      open={off.asked !== null}
      onOpenChange={(open) => {
        if (!open) off.close();
      }}
      title={WORDS.takeOffTitle(off.asked?.length ?? "")}
      line={WORDS.takeOffLine}
      commit={WORDS.takeOff}
      pending={off.pending}
      onConfirm={off.confirm}
    />
  );
}

/** The timer before it runs: one press starts it. */
function StartTimer({ page }: { page: MyStudyPage }) {
  const { hold } = usePaidWriteHold();
  return (
    <Group>
      <Row
        lead={
          <S.hours
            aria-hidden="true"
            className="fr:size-icon fr:text-text-muted"
          />
        }
        title={WORDS.alone}
        trailing={
          <Button
            variant="main"
            size="small"
            track="Start study timer"
            unmet={hold ?? null}
            pending={page.busy}
            onClick={page.start}
          >
            {WORDS.start}
          </Button>
        }
      />
    </Group>
  );
}

/**
 * The timer while it runs. A component of its own because it draws again
 * every second, and the list under it needn't.
 */
function RunningTimer({
  startedAt,
  page,
}: {
  startedAt: string;
  page: MyStudyPage;
}) {
  const { clock, since } = useStudyClock(startedAt, page.refresh);
  return (
    <div className="fr:flex fr:items-center fr:justify-between fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3">
      <div
        role="timer"
        aria-label={`${WORDS.alone}, ${clock}, ${since}`}
        className="fr:min-w-0"
      >
        <p className="fr:m-0 fr:text-display-large fr:tabular-nums fr:text-text">
          {clock}
        </p>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{since}</p>
      </div>
      <Button
        variant="main"
        track="Stop study timer"
        pending={page.busy}
        onClick={page.stop}
      >
        {WORDS.stop}
      </Button>
    </div>
  );
}
