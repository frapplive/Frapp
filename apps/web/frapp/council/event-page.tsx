"use client";

import { useState } from "react";
import { exportFileName, formatTimeOfDay, rowsToCsv } from "@repo/formatting";
import {
  COUNCIL_EVENT_WORDS as WORDS,
  councilChapterStandingAt,
  councilCheckInOffered,
  councilCount,
  councilEventChapterGroups,
  councilEventDay,
  councilEventFacts,
  councilEventOver,
  councilEventTotal,
  councilEventWhen,
  councilPersonLine,
  councilSemester,
  councilShare,
  councilSheetRows,
  isCouncilOnly,
  type CouncilEventChapter,
  type CouncilEventDetail,
  type CouncilEventPerson,
  type CouncilEventStanding,
} from "@repo/hooks/council-events";
import {
  useCouncilEventActions,
  useCouncilEventChapter,
} from "@repo/hooks/use-council-events";
import { failureLine } from "@repo/hooks/error-copy";
import { useNowDate } from "@repo/hooks/use-now";
import { moreLabel } from "@repo/validation";
import { downloadBlob } from "../download";
import { ConfirmDelete } from "../settings/roles-parts";
import { ReadOnlyRow } from "../shell/read-only-row";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { Face } from "@repo/ui/web/face";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { ProgressBar } from "@repo/ui/web/progress";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast, tellAs } from "../ui/toast";
import { CouncilCheckInButton } from "./event-check-in";
import { MemberMark } from "./recruitment-tables";

/**
 * One event on a council's calendar (#8909; boards ce-2, ce-5 and ce-6), in
 * the calendar's place: when and where, how many people are here of the ones
 * asked for, and each chapter's count. The counts move by themselves while
 * check-in is open. Once it is over the chapters are Short and Full, and
 * Download holds the names.
 *
 * Every council member reads the counts. Check-in, the names behind a
 * chapter, and changing the event are `council:calendar_manage`.
 */
export function CouncilEventPane({
  event,
  manage,
  names,
  openChapterId,
  onOpenChapter,
  onEdit,
  onDeleted,
  back,
  onClose,
  narrowed,
}: {
  event: CouncilEventDetail;
  manage: boolean;
  /** Reads the names behind a chapter's count, and downloads them. */
  names: boolean;
  openChapterId: string | null;
  onOpenChapter: (id: string) => void;
  onEdit: () => void;
  onDeleted: () => void;
  back: { to: string; onBack: () => void };
  onClose?: () => void;
  /** A pane is open beside it. */
  narrowed: boolean;
}) {
  const now = useNowDate();
  const actions = useCouncilEventActions(event.id, tellAs("council-event"));
  const [deleting, setDeleting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const over = councilEventOver(event, now) && !event.check_in_open;
  const councilOnly = isCouncilOnly(event);
  const total = councilEventTotal(event);
  const facts = councilEventFacts(event);
  const groups = councilEventChapterGroups(event, now);
  const checksIn = manage && !councilOnly && councilCheckInOffered(event, now);

  const download = () =>
    actions.download((people) =>
      downloadBlob(
        new Blob([rowsToCsv(councilSheetRows(people, event))], {
          type: "text/csv;charset=utf-8",
        }),
        exportFileName(`${event.name} ${WORDS.exportFile}`, "csv"),
      ),
    );
  const remove = () => {
    setRemoving(true);
    actions.remove().then(onDeleted, (error: unknown) => {
      setRemoving(false);
      setDeleting(false);
      errorToast({
        line: failureLine(error, WORDS.deleteFailed),
        track: "council event: delete failed",
      });
    });
  };

  const downloads: MenuEntry[] =
    names && checksIn && event.people > 0
      ? [
          {
            label: WORDS.download,
            icon: <Symbol name="download" />,
            onSelect: download,
          },
        ]
      : [];
  const more: MenuEntry[] = manage
    ? [
        { label: WORDS.edit, icon: <Symbol name="edit" />, onSelect: onEdit },
        ...downloads,
        "separator",
        {
          label: WORDS.delete,
          icon: <Symbol name="delete" />,
          danger: true,
          onSelect: () => setDeleting(true),
        },
      ]
    : downloads;

  return (
    <Pane
      width="fill"
      aria-label={event.name}
      className={narrowed ? "fr:max-w-pane-narrow" : undefined}
    >
      <PaneHeader
        title={event.name}
        back={back}
        more={more}
        action={
          checksIn ? (
            <CouncilCheckInButton event={event} actions={actions} />
          ) : names && event.people > 0 ? (
            <Button
              label={WORDS.download}
              variant="main"
              foldsTo="download"
              pending={actions.downloading}
              onClick={download}
            />
          ) : undefined
        }
        onClose={onClose}
      />
      <PaneBody>
        {narrowed ? null : <ReadOnlyRow />}
        <div className="fr:flex fr:flex-col fr:gap-1">
          {/* The header holds the page's heading for a screen reader. */}
          <p
            aria-hidden="true"
            className="fr:m-0 fr:break-words fr:text-display fr:text-text"
          >
            {event.name}
          </p>
          <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
            {over
              ? councilEventDay(event.starts_at, now)
              : councilEventWhen(event.starts_at, now)}
          </p>
          {facts ? (
            <p className="fr:m-0 fr:text-label fr:text-text-muted">{facts}</p>
          ) : null}
        </div>
        {event.description?.trim() ? (
          <p className="fr:m-0 fr:text-body fr:break-words fr:whitespace-pre-wrap fr:text-text">
            {event.description.trim()}
          </p>
        ) : null}
        {!councilOnly && (!over || event.check_in_used) ? (
          <Headline
            words={
              over
                ? WORDS.came(event.people.toLocaleString())
                : WORDS.hereCount(councilCount(total))
            }
            share={!over && total.needed > 0 ? councilShare(total) : null}
          />
        ) : null}
        {groups.map((group) => (
          <section key={group.key} className="fr:flex fr:flex-col fr:gap-2">
            <SectionHeader title={group.title} count={group.chapters.length} />
            <Group>
              {group.chapters.map((chapter) => (
                <ChapterRow
                  key={chapter.id}
                  chapter={chapter}
                  standing={councilChapterStandingAt(chapter, event, now)}
                  current={chapter.id === openChapterId}
                  onOpen={names ? () => onOpenChapter(chapter.id) : undefined}
                />
              ))}
            </Group>
          </section>
        ))}
      </PaneBody>
      <ConfirmDelete
        open={deleting}
        onOpenChange={setDeleting}
        words={{
          title: WORDS.deleteTitle(event.name),
          body: event.people > 0 ? WORDS.deleteUsedLine : WORDS.deleteLine,
          action: WORDS.delete,
        }}
        pending={removing}
        track="council event: delete"
        onConfirm={remove}
      />
    </Pane>
  );
}

/** The page's one figure, with its bar while there is something to fill. */
function Headline({ words, share }: { words: string; share: number | null }) {
  return (
    <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-4 fr:gap-y-2">
      <p className="fr:m-0 fr:text-title fr:text-text fr:tabular-nums">
        {words}
      </p>
      {share === null ? null : (
        <span className="fr:block fr:max-w-popover fr:min-w-time-column fr:flex-1">
          <ProgressBar share={share} />
        </span>
      )}
    </div>
  );
}

function ChapterRow({
  chapter,
  standing,
  current,
  onOpen,
}: {
  chapter: CouncilEventChapter;
  standing: CouncilEventStanding | null;
  current: boolean;
  onOpen?: () => void;
}) {
  return (
    <Row
      size="compact"
      lead={<MemberMark chapter={chapter} />}
      title={chapter.name}
      track="council event: chapter"
      current={current}
      onOpen={onOpen}
      trailing={<Count count={chapter} standing={standing} bar />}
    />
  );
}

/** How many of what was asked: a bar while it fills, then its check. */
function Count({
  count,
  standing,
  bar = false,
}: {
  count: { needed: number; here: number };
  standing: CouncilEventStanding | null;
  bar?: boolean;
}) {
  const short = standing === "short";
  return (
    <span className="fr:flex fr:items-center fr:gap-3">
      {bar && standing !== null && standing !== "full" ? (
        <span className="fr:block fr:w-time-column fr:max-narrow:hidden">
          <ProgressBar
            share={councilShare(count)}
            tone={short ? "late" : undefined}
          />
        </span>
      ) : null}
      <span
        className={cn(
          "fr:text-label fr:whitespace-nowrap fr:tabular-nums",
          standing === "full" ? "fr:text-text-muted" : "fr:text-text",
        )}
      >
        {councilCount(count)}
      </span>
      {standing === "full" ? (
        <StatusSymbol status="done" word={WORDS.full} />
      ) : short ? (
        <StatusSymbol status="waiting" word={WORDS.short} />
      ) : standing === "open" ? (
        <span
          aria-hidden="true"
          className="fr:size-status-button fr:max-narrow:hidden"
        />
      ) : null}
    </span>
  );
}

/**
 * One chapter at the event (boards ce-5 and ce-6), beside it: who is here,
 * when they came, and how the chapter has done this semester. A name someone
 * typed at the door says so, and is the only kind that can be taken off.
 */
export function CouncilEventChapterPane({
  event,
  chapter,
  onClose,
  back,
}: {
  event: CouncilEventDetail;
  chapter: CouncilEventChapter;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
}) {
  const now = useNowDate();
  const read = useCouncilEventChapter(event, chapter.id);
  const actions = useCouncilEventActions(event.id, tellAs("council-event"));
  const [removing, setRemoving] = useState<CouncilEventPerson | null>(null);
  const [pending, setPending] = useState(false);
  const over = councilEventOver(event, now) && !event.check_in_open;
  const standing = councilChapterStandingAt(chapter, event, now);
  const semester = read.data ? councilSemester(read.data) : null;
  const remove = () => {
    if (!removing) return;
    setPending(true);
    actions
      .removeName(removing.id)
      .catch((error: unknown) =>
        errorToast({
          line: failureLine(error, WORDS.removeFailed),
          track: "council event: remove name failed",
        }),
      )
      .finally(() => {
        setPending(false);
        setRemoving(null);
      });
  };

  let body;
  if (read.data) {
    const { people } = read.data;
    body = (
      <>
        {people.length === 0 ? (
          <EmptyLine line={over ? WORDS.nobodyCame : WORDS.nobodyYet} />
        ) : (
          <Group>
            {people.map((person) => (
              <PersonRow
                key={person.id}
                person={person}
                onRemove={() => setRemoving(person)}
              />
            ))}
          </Group>
        )}
        {semester ? (
          <section className="fr:flex fr:flex-col fr:gap-2">
            <SectionHeader
              title={WORDS.semester}
              count={WORDS.semesterFull(semester.full, semester.events.length)}
            />
            <Group>
              {semester.events.map((each) => (
                <Row
                  key={each.id}
                  size="compact"
                  title={each.name}
                  meta={councilEventDay(each.starts_at, now)}
                  trailing={
                    <Count
                      count={each}
                      standing={each.here >= each.needed ? "full" : "short"}
                    />
                  }
                />
              ))}
            </Group>
          </section>
        ) : null}
      </>
    );
  } else if (read.isError) {
    body = (
      <ErrorCard
        title={WORDS.chapterCantLoad}
        error={read.error}
        retrying={read.isFetching}
        onRetry={() => void read.refetch()}
      />
    );
  } else {
    body = (
      <Skeleton label={WORDS.eventLoading}>
        <SkeletonRow lead="person" size="compact" />
        <SkeletonRow lead="person" size="compact" />
      </Skeleton>
    );
  }

  return (
    <Pane width="fill" aria-label={chapter.name}>
      <PaneHeader
        title={chapter.name}
        lead={back ? undefined : <MemberMark chapter={chapter} />}
        back={back}
        onClose={back ? undefined : onClose}
      />
      <PaneBody>
        {back ? (
          <div className="fr:flex fr:min-w-0 fr:items-center fr:gap-3">
            <MemberMark chapter={chapter} />
            <p
              aria-hidden="true"
              className="fr:m-0 fr:min-w-0 fr:break-words fr:text-title"
            >
              {chapter.name}
            </p>
          </div>
        ) : null}
        {over && !event.check_in_used ? null : (
          <Headline
            words={
              over
                ? WORDS.came(councilCount(chapter))
                : WORDS.hereCount(councilCount(chapter))
            }
            share={standing === "open" ? councilShare(chapter) : null}
          />
        )}
        {body}
      </PaneBody>
      <ConfirmDelete
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        words={{
          title: WORDS.removeNameTitle(removing?.name ?? ""),
          action: WORDS.remove,
        }}
        pending={pending}
        track="council event: remove name"
        onConfirm={remove}
      />
    </Pane>
  );
}

function PersonRow({
  person,
  onRemove,
}: {
  person: CouncilEventPerson;
  onRemove: () => void;
}) {
  const entries: MenuEntry[] = person.typed
    ? [
        {
          label: WORDS.removeName,
          icon: <Symbol name="close" />,
          danger: true,
          onSelect: onRemove,
        },
      ]
    : [];
  const line = councilPersonLine(person);
  const came = [
    ...(person.typed ? [WORDS.typed] : []),
    formatTimeOfDay(person.checked_in_at),
  ];
  return (
    <Row
      size="compact"
      lead={<Face size="small" name={person.name} />}
      title={person.name}
      meta={
        <>
          {line}
          {/* The name keeps its room in a narrow window. */}
          <span className="fr:narrow:hidden">
            {[...(line ? [""] : []), ...came].join(" · ")}
          </span>
        </>
      }
      menu={entries}
      menuLabel={moreLabel(person.name)}
      trailing={
        <span className="fr:flex fr:items-center fr:gap-2 fr:text-meta fr:whitespace-nowrap fr:text-text-muted">
          <span className="fr:flex fr:gap-2 fr:tabular-nums fr:max-narrow:hidden">
            {came.map((word) => (
              <span key={word}>{word}</span>
            ))}
          </span>
          {entries.length > 0 ? (
            <MoreMenu label={moreLabel(person.name)} entries={entries} />
          ) : null}
        </span>
      }
    />
  );
}
