"use client";

import { memo, type ReactNode } from "react";
import {
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilCandidateName,
  councilFormShort,
  councilNextSort,
  councilSignedUpDay,
  type CouncilCandidate,
  type CouncilCandidateForm,
  type CouncilChapterCounts,
  type CouncilSort,
  type CouncilSortKey,
  type CouncilStat,
} from "@repo/hooks/council-recruitment";
import { useCurrentChapter } from "@repo/hooks";
import type { KeptChapter } from "@repo/hooks/kept-shell";
import { size } from "@repo/theme/tokens";
import { ChapterMark } from "../shell/chapter-mark";
import { cn } from "../ui/cn";
import { useElementWidth } from "../ui/element-width";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { pressAttributes } from "../ui/press-name";
import { S } from "../ui/symbol";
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

/** A member chapter's mark, on the neutral tile its Chapters page draws. */
export function MemberMark({
  chapter,
}: {
  chapter: Pick<CouncilChapterCounts, "name" | "mark_text"> | undefined;
}) {
  return (
    <ChapterMark
      name={chapter?.name ?? WORDS.formerChapter}
      size="wide"
      tone="neutral"
      text={chapter?.mark_text}
    />
  );
}

/** Whose form it was: the council's own mark, or the chapter's. */
export function FormMark({
  form,
  chapters,
}: {
  form: Pick<CouncilCandidateForm, "chapter_id">;
  chapters: ChaptersById;
}) {
  const council = useCurrentChapter().data as KeptChapter | undefined;
  return form.chapter_id === null ? (
    <ChapterMark
      name={council?.name}
      branding={council?.branding}
      logoUrl={council?.logo_url}
      size="wide"
    />
  ) : (
    <MemberMark chapter={chapters.get(form.chapter_id)} />
  );
}

/** "Joined", with the check every settled thing wears. */
export function JoinedMark() {
  return (
    <span className="fr:flex fr:shrink-0 fr:items-center fr:gap-1.5 fr:text-label fr:text-text">
      <S.done aria-hidden="true" className="fr:size-icon-small fr:text-ok" />
      {WORDS.joined}
    </span>
  );
}

/**
 * The page's numbers, read as sentences: "412 signed up". `aside` is a quiet
 * line at the row's end: where the season stands.
 */
export function StatLine({
  stats,
  aside,
}: {
  stats: readonly CouncilStat[];
  aside?: string;
}) {
  return (
    <div className="fr:flex fr:flex-wrap fr:items-baseline fr:gap-x-8 fr:gap-y-2">
      {stats.length > 0 ? (
        <dl className="fr:m-0 fr:flex fr:flex-wrap fr:gap-x-8 fr:gap-y-2">
          {stats.map((stat) => (
            <div
              key={stat.key}
              data-stat={stat.key}
              className="fr:flex fr:flex-row-reverse fr:items-baseline fr:gap-2"
            >
              <dt className="fr:text-label fr:text-text-muted">{stat.label}</dt>
              <dd className="fr:m-0 fr:text-title fr:text-text fr:tabular-nums">
                {stat.value.toLocaleString()}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {aside ? (
        <p className="fr:m-0 fr:ml-auto fr:text-label fr:text-text-muted">
          {aside}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Below what width each column folds, on the table's own width, least read
 * first. The name and the form always show: they are what the council came
 * for (Paul, 2026-12-22), and the pane holds what a folded column drops.
 */
const CANDIDATE_FOLDS = {
  signedUp: size.paneNarrow - size.row,
  classYear: size.paneNarrow + size.row,
  picked: size.paneNarrow,
} as const;

/** A chapter's bar, as a share of the most picked one's, in percent. */
function share(count: number, most: number): number {
  return Math.round((count / most) * 100);
}

/** How many chapters' marks a row draws before it counts the rest. */
const MARKS_SHOWN = 4;

/**
 * Everyone on the council's list (board rc-1): who they are, the form they
 * filled out, the chapters they picked, and the day they signed up. A press
 * on the name opens them beside it. `onOpen` keeps its identity while the
 * list is typed in and sorted, or every row is drawn again.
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
            {header("form", WORDS.form)}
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
  const [form, ...others] = candidate.forms;
  return (
    <tr
      data-row={candidate.id}
      aria-current={current ? "true" : undefined}
      className={tableRowClass(current)}
    >
      <TableCell wide>
        <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-3">
          <Face size="medium" name={name} />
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
      <TableCell>
        {form ? (
          <span className="fr:flex fr:items-center fr:gap-2">
            <FormMark form={form} chapters={chapters} />
            <span className="fr:max-w-board-column fr:truncate">
              {councilFormShort(form, chapters)}
            </span>
            {others.length > 0 ? (
              <span className="fr:text-meta fr:text-text-faint">
                +{others.length}
              </span>
            ) : null}
          </span>
        ) : (
          <TableNothing label={WORDS.noForm} />
        )}
      </TableCell>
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

/** The chapters a person picked, by mark, and Joined once they are in one. */
function Picked({
  candidate,
  chapters,
}: {
  candidate: CouncilCandidate;
  chapters: ChaptersById;
}) {
  const joined = candidate.joined_chapter_ids;
  const ids = joined.length > 0 ? joined : candidate.chapter_ids;
  if (ids.length === 0) return <TableNothing label={WORDS.nonePicked} />;
  const names = ids.map((id) => chapters.get(id)?.name ?? WORDS.formerChapter);
  // One more than fits is drawn rather than counted as "+1".
  const shown = ids.length > MARKS_SHOWN + 1 ? ids.slice(0, MARKS_SHOWN) : ids;
  return (
    <span className="fr:flex fr:items-center fr:gap-1.5">
      <span className="fr:sr-only">{names.join(", ")}</span>
      <span aria-hidden="true" className="fr:flex fr:items-center fr:gap-1">
        {shown.map((id) => (
          <MemberMark key={id} chapter={chapters.get(id)} />
        ))}
        {shown.length < ids.length ? (
          <span className="fr:text-meta fr:text-text-faint">
            +{ids.length - shown.length}
          </span>
        ) : null}
      </span>
      {joined.length > 0 ? <JoinedMark /> : null}
    </span>
  );
}

/**
 * The member chapters by how many people picked them (board rc-2). A press
 * on one opens its candidates beside the table.
 */
export function ChapterTable({
  chapters,
  openId,
  onOpen,
}: {
  /** Already narrowed and sorted by the page. */
  chapters: readonly CouncilChapterCounts[];
  openId: string | null;
  onOpen: (id: string) => void;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const roomy = width === null || width >= size.paneNarrow;
  const most = Math.max(1, ...chapters.map((c) => c.interested));
  return (
    <div ref={ref} className="fr:min-w-0">
      <table aria-label={WORDS.chapters} className={TABLE_CLASS}>
        <thead>
          <tr>
            <TableHeader label={WORDS.chapter} />
            <TableHeader label={WORDS.interested} end={!roomy} />
            {roomy ? <TableHeader label={WORDS.bidsOut} end /> : null}
            <TableHeader label={WORDS.joined} end />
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
                  <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-3">
                    <MemberMark chapter={chapter} />
                    <TableName
                      track="Open chapter"
                      onOpen={() => onOpen(chapter.chapter_id)}
                    >
                      {chapter.name}
                    </TableName>
                  </span>
                </TableCell>
                <TableCell end={!roomy}>
                  <span className="fr:flex fr:items-center fr:gap-3 fr:tabular-nums">
                    {roomy ? (
                      <span
                        aria-hidden="true"
                        className="fr:h-1 fr:w-time-column fr:overflow-hidden fr:rounded-full fr:bg-line"
                      >
                        <span
                          className="fr:block fr:h-full fr:rounded-full fr:bg-text"
                          style={{
                            width: `${share(chapter.interested, most)}%`,
                          }}
                        />
                      </span>
                    ) : null}
                    {chapter.interested}
                  </span>
                </TableCell>
                {roomy ? (
                  <TableCell end>
                    {chapter.invited ? null : chapter.bids_out}
                  </TableCell>
                ) : null}
                <TableCell end muted={chapter.invited}>
                  {chapter.invited ? WORDS.invited : chapter.joined}
                </TableCell>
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
 * Who joined where, once the season has ended (board rc-6): a section per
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
              <MemberMark chapter={chapter} />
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
                        lead={<Face size="small" name={name} />}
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
