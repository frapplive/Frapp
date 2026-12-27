"use client";

import {
  STUDY_HOURS_WORDS as WORDS,
  type MyStudyRow,
} from "@repo/hooks/study-hours";
import {
  useStudyClock,
  useTakeOffStudy,
  type useMyStudyPage,
} from "@repo/hooks/study-hours-page";
import { RECORD_COLORS } from "@repo/hooks/profile-records";
import { ticket } from "@repo/theme/paper";
import { KindDay } from "@repo/ui/web/kind-mark";
import { eventWebHref, moreLabel } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { ConfirmDialog } from "../tasks/task-dialogs";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { EmptyPlace } from "../ui/empty-place";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Plate, PlateRow } from "../ui/plate";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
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

  if (query.data === undefined || page.nextComing) {
    return query.isError && query.data === undefined ? (
      <ErrorCard
        title={WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    ) : (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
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
                  <KindDay color={session.color ?? "plain"} day={session.day} />
                }
                wrap
                title={session.place}
                meta={session.when}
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

      {rows.length === 0 ? (
        <EmptyPlace place="study" />
      ) : (
        <section>
          <SectionHeader title={WORDS.semester} count={rows.length} />
          <Group aria-label={WORDS.semester}>
            {rows.map((row) => (
              <SessionRow key={row.id} row={row} onTakeOff={off.ask} />
            ))}
          </Group>
        </section>
      )}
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
  row: MyStudyRow;
  onTakeOff: (row: MyStudyRow) => void;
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
      lead={<KindDay color={RECORD_COLORS.study} day={row.day} />}
      title={row.title}
      meta={row.meta}
      label={row.spoken}
      href={row.eventId ? eventWebHref(row.eventId) : undefined}
      menu={entries}
      menuLabel={label}
      trailing={
        row.eventId ? (
          // As wide as the ⋯ of the rows beside it, so the two line up.
          <span className="fr:pointer-events-none fr:grid fr:size-control-small fr:place-items-center">
            <S.open
              aria-hidden="true"
              className="fr:size-icon-small fr:text-text-faint"
            />
          </span>
        ) : (
          <SessionMore label={label} entries={entries} />
        )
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
    <Plate
      color={ticket[RECORD_COLORS.study].stub}
      over={WORDS.alone}
      name={(atClass) => (
        <p
          role="timer"
          aria-label={`${WORDS.alone}, ${clock}, ${since}`}
          className={cn(atClass, "fr:tabular-nums")}
        >
          {clock}
        </p>
      )}
    >
      <PlateRow label={since}>
        <Button
          variant="main"
          size="small"
          track="Stop study timer"
          pending={page.busy}
          onClick={page.stop}
        >
          {WORDS.stop}
        </Button>
      </PlateRow>
    </Plate>
  );
}
