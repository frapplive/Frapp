"use client";

import { memo, type ReactNode } from "react";
import {
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilCandidateName,
  councilChapterLine,
  councilNextSort,
  councilRowMarks,
  councilSignedUpDay,
  type CouncilCandidate,
  type CouncilChapterCounts,
  type CouncilSort,
  type CouncilSortKey,
} from "@repo/hooks/council-recruitment";
import { useMemberAvatarPaint } from "@repo/hooks/member-avatar-paint";
import { size } from "@repo/theme/tokens";
import { ChapterMark, markOf } from "@repo/ui/web/chapter-mark";
import { MarkRow } from "@repo/ui/web/mark-row";
import { ProgressBar } from "@repo/ui/web/progress";
import { cn } from "../ui/cn";
import { useElementWidth } from "../ui/element-width";
import { Face } from "@repo/ui/web/face";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { pressAttributes } from "@repo/ui/web/press-name";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import {
  TABLE_BODY_CLASS,
  TABLE_CLASS,
  TableCell,
  TableHeader,
  TableName,
  TableNothing,
  tableRowClass,
} from "../ui/table";

export type ChaptersById = ReadonlyMap<string, CouncilChapterCounts>;

/**
 * Below what width each column folds, on the table's own width, least read
 * first. The name always shows, and always has room to read whole (#9083);
 * the pane holds what a folded column drops.
 */
const CANDIDATE_FOLDS = {
  signedUp: size.paneNarrow - size.row,
  classYear: size.paneNarrow + size.row,
  picked: size.paneNarrow,
} as const;

/** A chapter's bar, as a share of the most picked one's. */
function share(count: number, most: number): number {
  return count / most;
}

/** How many chapters' marks a row draws before it counts the rest. */
const MARKS_SHOWN = 4;

/**
 * Everyone on the council's list: who they are, the chapters they picked, and
 * the day they signed up. A press on the name opens them beside it. `onOpen`
 * keeps its identity while the list is typed in and sorted, or every row is
 * drawn again.
 */
export function CandidateTable({
  candidates,
  chapters,
  sort,
  onSortChange,
  openId,
  onOpen,
}: {
  /** Already narrowed and sorted by the page. */
  candidates: readonly CouncilCandidate[];
  chapters: ChaptersById;
  sort: CouncilSort;
  onSortChange: (sort: CouncilSort) => void;
  openId: string | null;
  onOpen: (id: string) => void;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const shows = (column: keyof typeof CANDIDATE_FOLDS) =>
    width === null || width >= CANDIDATE_FOLDS[column];
  const header = (key: CouncilSortKey, label: string, end = false) => (
    <TableHeader
      label={label}
      sort={sort.key === key ? sort.dir : null}
      onSort={() => onSortChange(councilNextSort(sort, key))}
      end={end}
    />
  );
  return (
    <div ref={ref} className="fr:min-w-0">
      <table aria-label={WORDS.candidates} className={TABLE_CLASS}>
        <thead>
          <tr>
            {header("name", WORDS.name)}
            {shows("classYear") ? header("class", WORDS.classYear) : null}
            {shows("picked") ? header("picked", WORDS.picked) : null}
            {shows("signedUp")
              ? header("signed_up", WORDS.signedUp, true)
              : null}
          </tr>
        </thead>
        <tbody className={TABLE_BODY_CLASS}>
          {candidates.map((candidate) => (
            <CandidateRow
              key={candidate.id}
              candidate={candidate}
              chapters={chapters}
              current={candidate.id === openId}
              classYear={shows("classYear")}
              picked={shows("picked")}
              signedUp={shows("signedUp")}
              onOpen={onOpen}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * One person's row. Kept as it was while its person hasn't changed, so typing
 * in Search doesn't draw a thousand of them again.
 */
const CandidateRow = memo(function CandidateRow({
  candidate,
  chapters,
  current,
  classYear,
  picked,
  signedUp,
  onOpen,
}: {
  candidate: CouncilCandidate;
  chapters: ChaptersById;
  /** Open beside the list. */
  current: boolean;
  /** Whether each foldable column is drawn. */
  classYear: boolean;
  picked: boolean;
  signedUp: boolean;
  onOpen: (id: string) => void;
}) {
  const name = councilCandidateName(candidate);
  const paint = useMemberAvatarPaint();
  return (
    <tr
      data-row={candidate.id}
      aria-current={current ? "true" : undefined}
      className={tableRowClass(current)}
    >
      <TableCell wide>
        <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-3">
          <Face size="medium" name={name} tint={paint(candidate.id, null)} />
          <TableName track="Open candidate" onOpen={() => onOpen(candidate.id)}>
            {name}
          </TableName>
        </span>
      </TableCell>
      {classYear ? (
        <TableCell muted>
          {candidate.class_year ?? <TableNothing label={WORDS.noneGiven} />}
        </TableCell>
      ) : null}
      {picked ? (
        <TableCell>
          <Picked candidate={candidate} chapters={chapters} />
        </TableCell>
      ) : null}
      {signedUp ? (
        <TableCell muted end>
          {councilSignedUpDay(candidate)}
        </TableCell>
      ) : null}
    </tr>
  );
});

/** The chapters a person picked, by mark, or the one they joined. */
function Picked({
  candidate,
  chapters,
}: {
  candidate: CouncilCandidate;
  chapters: ChaptersById;
}) {
  const { joined, marks } = councilRowMarks(candidate, chapters);
  if (marks.length === 0) return <TableNothing label={WORDS.nonePicked} />;
  return (
    <span className="fr:flex fr:items-center fr:gap-2">
      <MarkRow chapters={marks} shown={MARKS_SHOWN} size="wide" />
      {joined ? <StatusSymbol status="done" word={WORDS.joined} /> : null}
    </span>
  );
}

/**
 * The member chapters by how many people picked them. A press
 * on one opens its candidates beside the table.
 */
export function ChapterTable({
  chapters,
  ended,
  openId,
  onOpen,
}: {
  /** Already narrowed and sorted by the page. */
  chapters: readonly CouncilChapterCounts[];
  /** The season has closed: its bids are counted, not out. */
  ended: boolean;
  openId: string | null;
  onOpen: (id: string) => void;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const roomy = width === null || width >= size.paneNarrow;
  // Too narrow for a name beside its numbers: they go under it (#9083).
  const under = width !== null && width < size.paneNarrow - size.row;
  const most = Math.max(1, ...chapters.map((c) => c.interested));
  return (
    <div ref={ref} className="fr:min-w-0">
      <table aria-label={WORDS.chapters} className={TABLE_CLASS}>
        <thead>
          <tr>
            <TableHeader label={WORDS.chapter} />
            {under ? null : (
              <TableHeader label={WORDS.interested} end={!roomy} />
            )}
            {roomy ? <TableHeader label={WORDS.bidsOut} end /> : null}
            {under ? null : <TableHeader label={WORDS.joined} end />}
          </tr>
        </thead>
        <tbody className={TABLE_BODY_CLASS}>
          {chapters.map((chapter) => {
            const current = chapter.chapter_id === openId;
            return (
              <tr
                key={chapter.chapter_id}
                data-row={chapter.chapter_id}
                aria-current={current ? "true" : undefined}
                className={tableRowClass(current)}
              >
                <TableCell wide>
                  <span
                    className={cn(
                      "fr:flex fr:min-w-0 fr:items-center fr:gap-3",
                      under && "fr:py-2",
                    )}
                  >
                    <ChapterMark {...markOf(chapter)} size="wide" />
                    <span className="fr:min-w-0">
                      <TableName
                        track="Open chapter"
                        onOpen={() => onOpen(chapter.chapter_id)}
                      >
                        {chapter.name}
                      </TableName>
                      {under ? (
                        <span className="fr:block fr:text-meta fr:whitespace-normal fr:text-text-muted">
                          {[
                            councilChapterLine(chapter, ended),
                            chapter.invited
                              ? WORDS.invited
                              : WORDS.joinedCount(chapter.joined),
                          ].join(" · ")}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </TableCell>
                {under ? null : (
                  <TableCell end={!roomy}>
                    <span className="fr:flex fr:items-center fr:gap-3 fr:tabular-nums">
                      {roomy ? (
                        <span className="fr:w-time-column">
                          <ProgressBar
                            share={share(chapter.interested, most)}
                          />
                        </span>
                      ) : null}
                      {chapter.interested}
                    </span>
                  </TableCell>
                )}
                {roomy ? (
                  <TableCell end>
                    {chapter.invited ? null : chapter.bids_out}
                  </TableCell>
                ) : null}
                {under ? null : (
                  <TableCell end muted={chapter.invited}>
                    {chapter.invited ? WORDS.invited : chapter.joined}
                  </TableCell>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** How many of a chapter's new members its section shows before "9 more". */
const JOINED_SHOWN = 5;

/**
 * Who joined where, once the season has ended: a section per
 * chapter with its new members, in the page's order.
 */
export function JoinedByChapter({
  chapters,
  candidates,
  onOpenCandidate,
  onOpenChapter,
}: {
  chapters: readonly CouncilChapterCounts[];
  candidates: readonly CouncilCandidate[];
  onOpenCandidate: (id: string) => void;
  onOpenChapter: (id: string) => void;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const paint = useMemberAvatarPaint();
  return (
    <div ref={ref} className="fr:flex fr:flex-col fr:gap-6">
      {chapters.map((chapter) => {
        const joined = candidates.filter((c) =>
          c.joined_chapter_ids.includes(chapter.chapter_id),
        );
        const shown =
          joined.length > JOINED_SHOWN + 1
            ? joined.slice(0, JOINED_SHOWN)
            : joined;
        return (
          <section
            key={chapter.chapter_id}
            aria-label={chapter.name}
            className="fr:flex fr:flex-col fr:gap-2"
          >
            <div className="fr:flex fr:items-center fr:gap-3">
              <ChapterMark {...markOf(chapter)} size="wide" />
              <h2 className="fr:m-0 fr:flex fr:min-w-0 fr:flex-1">
                <TableName
                  track="Open chapter"
                  onOpen={() => onOpenChapter(chapter.chapter_id)}
                >
                  {chapter.name}
                </TableName>
              </h2>
              <span className="fr:shrink-0 fr:text-label fr:text-text-muted fr:tabular-nums">
                {chapter.invited
                  ? WORDS.invited
                  : WORDS.joinedCount(chapter.joined)}
              </span>
            </div>
            {shown.length > 0 ? (
              <ul
                className={cn(
                  "fr:m-0 fr:grid fr:list-none fr:gap-2 fr:p-0",
                  width !== null && width < size.paneNarrow
                    ? "fr:grid-cols-2"
                    : "fr:grid-cols-3",
                )}
              >
                {shown.map((candidate) => {
                  const name = councilCandidateName(candidate);
                  return (
                    <li key={candidate.id}>
                      <Tile
                        track="Open candidate"
                        onOpen={() => onOpenCandidate(candidate.id)}
                        lead={
                          <Face
                            size="small"
                            name={name}
                            tint={paint(candidate.id, null)}
                          />
                        }
                      >
                        {name}
                      </Tile>
                    </li>
                  );
                })}
                {shown.length < joined.length ? (
                  <li>
                    <Tile
                      quiet
                      track="Open chapter"
                      onOpen={() => onOpenChapter(chapter.chapter_id)}
                    >
                      {WORDS.more(joined.length - shown.length)}
                    </Tile>
                  </li>
                ) : null}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function Tile({
  lead,
  quiet = false,
  track,
  onOpen,
  children,
}: {
  lead?: ReactNode;
  quiet?: boolean;
  track: string;
  onOpen: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      {...pressAttributes(track)}
      className={cn(
        "fr:flex fr:min-h-row-compact fr:w-full fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-control fr:border fr:border-line fr:px-3 fr:text-left fr:text-label fr:hover:bg-fill-hover",
        quiet
          ? "fr:bg-transparent fr:text-text-muted"
          : "fr:bg-raised fr:text-text",
        FOCUS_CLASS,
      )}
    >
      {lead}
      <span className="fr:min-w-0 fr:truncate">{children}</span>
    </button>
  );
}
