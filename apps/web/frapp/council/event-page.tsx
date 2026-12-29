"use client";

import { Fragment, useState, type ComponentProps, type ReactNode } from "react";
import { exportFileName, formatTimeOfDay, rowsToCsv } from "@repo/formatting";
import { councilEventTicket } from "@repo/hooks/council-event-ticket";
import {
  COUNCIL_EVENT_WORDS as WORDS,
  councilChapterFigure,
  councilCheckInOffered,
  councilCount,
  councilEventChapterGroups,
  councilEventDone,
  councilPersonLine,
  councilShare,
  councilSheetRows,
  isCouncilOnly,
  type CouncilEventChapter,
  type CouncilEventDetail,
  type CouncilEventPerson,
} from "@repo/hooks/council-events";
import { useMemberAvatarPaint } from "@repo/hooks/member-avatar-paint";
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
import { ChapterMark, markOf } from "@repo/ui/web/chapter-mark";
import { ChapterTile, ChapterTiles } from "@repo/ui/web/chapter-tile";
import { OpenedDay } from "@repo/ui/web/day-ticket";
import { EventTicket } from "@repo/ui/web/event-ticket";
import { Face } from "@repo/ui/web/face";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { ProgressBar } from "@repo/ui/web/progress";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import {
  Skeleton,
  SkeletonClassCards,
  SkeletonHeading,
  SkeletonRow,
  SkeletonTicket,
} from "@repo/ui/web/skeleton";
import { errorToast, tellAs } from "@repo/ui/web/toast";
import { ChapterSemester } from "./chapter-semester";
import { CouncilCheckInButton } from "./event-check-in";

/**
 * One event on a council's calendar (#8909, #9148), in the calendar's place:
 * its ticket, as a chapter's opened event has, and a tile for each chapter
 * that lights once it has sent enough. The counts move by themselves while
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
  const groups = councilEventChapterGroups(event, now);
  const checksIn =
    manage && !isCouncilOnly(event) && councilCheckInOffered(event, now);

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
            icon: "download",
            onSelect: download,
          },
        ]
      : [];
  const more: MenuEntry[] = manage
    ? [
        { label: WORDS.edit, icon: "edit", onSelect: onEdit },
        ...downloads,
        "separator",
        {
          label: WORDS.delete,
          icon: "delete",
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
        <SideBySide
          ticket={<EventHead event={event} now={now} />}
          chapters={
            groups.length > 0 &&
            groups.map((group) => (
              <section key={group.key} className="fr:flex fr:flex-col fr:gap-2">
                <SectionHeader
                  title={group.title}
                  count={group.chapters.length}
                />
                <ChapterTiles>
                  {group.chapters.map((chapter) => (
                    <ChapterTile
                      key={chapter.id}
                      chapter={chapter}
                      count={councilCount(chapter)}
                      share={councilShare(chapter)}
                      track="council event: chapter"
                      current={chapter.id === openChapterId}
                      onOpen={
                        names ? () => onOpenChapter(chapter.id) : undefined
                      }
                    />
                  ))}
                </ChapterTiles>
              </section>
            ))
          }
        />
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

/** The ticket, with its chapters beside it where the pane has the room. */
function SideBySide({
  ticket,
  chapters,
}: {
  ticket: ReactNode;
  chapters: ReactNode;
}) {
  if (!chapters) return ticket;
  return (
    <div className="fr:@container">
      <div className="fr:grid fr:grid-cols-1 fr:items-start fr:gap-5 fr:@two-up:grid-cols-7 fr:@two-up:gap-6">
        <div className="fr:min-w-0 fr:@two-up:col-span-3">{ticket}</div>
        <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-5 fr:@two-up:col-span-4">
          {chapters}
        </div>
      </div>
    </div>
  );
}

/** An event's page while it is being read, in the shape of what lands. */
export function CouncilEventSkeleton() {
  return (
    <Skeleton label={WORDS.eventLoading}>
      <SideBySide
        ticket={<SkeletonTicket next />}
        chapters={
          <>
            <SkeletonHeading />
            <SkeletonClassCards count={6} />
          </>
        }
      />
    </Skeleton>
  );
}

/** The event as its ticket, opened. The header reads its name aloud. */
function EventHead({ event, now }: { event: CouncilEventDetail; now: Date }) {
  const { over, ticket } = councilEventTicket(event, now);
  const name = (atClass: string) => (
    <p aria-hidden="true" className={atClass}>
      {event.name}
    </p>
  );
  return over ? (
    <OpenedDay {...ticket} name={name} />
  ) : (
    <EventTicket {...ticket} name={name} />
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
  const paint = useMemberAvatarPaint();
  const figure = councilChapterFigure(chapter, event, now);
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
          <EmptyLine
            line={
              councilEventDone(event, now) ? WORDS.nobodyCame : WORDS.nobodyYet
            }
          />
        ) : (
          <Group>
            {people.map((person) => (
              <PersonRow
                key={person.id}
                person={person}
                tint={paint(person.id, null)}
                onRemove={() => setRemoving(person)}
              />
            ))}
          </Group>
        )}
        <ChapterSemester counted detail={read.data} />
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
        lead={
          back ? undefined : <ChapterMark {...markOf(chapter)} size="wide" />
        }
        back={back}
        onClose={back ? undefined : onClose}
      />
      <PaneBody>
        {back ? (
          <div className="fr:flex fr:min-w-0 fr:items-center fr:gap-3">
            <ChapterMark {...markOf(chapter)} size="wide" />
            <p
              aria-hidden="true"
              className="fr:m-0 fr:min-w-0 fr:break-words fr:text-title"
            >
              {chapter.name}
            </p>
          </div>
        ) : null}
        {figure ? (
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-4 fr:gap-y-2">
            <p className="fr:m-0 fr:text-title fr:text-text fr:tabular-nums">
              {figure.words}
            </p>
            {figure.share === null ? null : (
              <span className="fr:block fr:max-w-popover fr:min-w-time-column fr:flex-1">
                <ProgressBar share={figure.share} />
              </span>
            )}
          </div>
        ) : null}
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
  tint,
  onRemove,
}: {
  person: CouncilEventPerson;
  tint: ComponentProps<typeof Face>["tint"];
  onRemove: () => void;
}) {
  const entries: MenuEntry[] = person.typed
    ? [
        {
          label: WORDS.removeName,
          icon: "close",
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
      lead={<Face size="small" name={person.name} tint={tint} />}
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
