"use client";

import type { ReactNode } from "react";
import {
  COUNCIL_RECRUITMENT_WORDS as RECRUITMENT,
  councilCandidateName,
  councilSignedUpDay,
} from "@repo/hooks/council-recruitment";
import {
  SCHOOL_PAGE_WORDS as WORDS,
  schoolCandidateLines,
  schoolChapterLine,
  schoolFormName,
  schoolPageStats,
  schoolPhone,
} from "@repo/hooks/council-school";
import type { useSchoolPageView } from "@repo/hooks/use-council-school";
import type {
  SchoolPage,
  SchoolPageCandidate,
  SchoolPageChapter,
  SchoolPiece,
} from "@repo/validation";
import { ChapterMark } from "@repo/ui/web/chapter-mark";
import { useElementWidth } from "../ui/element-width";
import { Face } from "@repo/ui/web/face";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { ViewSwitch } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import {
  TABLE_BODY_CLASS,
  TABLE_CLASS,
  TableCell,
  TableHeader,
  TableNothing,
  tableRowClass,
} from "../ui/table";

/**
 * What a council shares with its school (#8827): the numbers over one list
 * at a time, holding only the pieces the council ticked. The school's page
 * (`school-page.tsx`) and the council's preview beside the ticks
 * (`school-section.tsx`) are this one drawing. `most` cuts a list short.
 */
export function SchoolPageBody({
  page,
  shown,
  most,
}: {
  page: SchoolPage;
  shown: ReturnType<typeof useSchoolPageView>;
  most?: number;
}) {
  const { views, view, setView } = shown;
  const stats = schoolPageStats(page);
  if (stats.length === 0 && !view) return <EmptyLine line={WORDS.nothing} />;
  return (
    <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-4">
      {stats.length > 0 || views.length > 1 ? (
        <div className="fr:flex fr:flex-wrap fr:items-center fr:justify-between fr:gap-3">
          <dl className="fr:m-0 fr:flex fr:flex-wrap fr:gap-x-8 fr:gap-y-2">
            {stats.map((stat) => (
              <div
                key={stat.key}
                data-stat={stat.key}
                className="fr:flex fr:flex-row-reverse fr:items-baseline fr:gap-2"
              >
                <dt className="fr:text-label fr:text-text-muted">
                  {stat.label}
                </dt>
                <dd className="fr:m-0 fr:text-title fr:text-text fr:tabular-nums">
                  {stat.value.toLocaleString()}
                </dd>
              </div>
            ))}
          </dl>
          {view && views.length > 1 ? (
            <ViewSwitch
              label={WORDS.views}
              views={views}
              value={view}
              onChange={setView}
            />
          ) : null}
        </div>
      ) : null}
      {view === "candidates" ? <Candidates page={page} most={most} /> : null}
      {view === "chapters" ? (
        <Chapters chapters={page.chapters ?? []} most={most} />
      ) : null}
      {view === "officers" ? (
        <Short
          rows={page.officers ?? []}
          most={most}
          empty={WORDS.noOfficers}
          label={WORDS.officers}
        >
          {(officer, at) => (
            <Row
              key={at}
              lead={<Face size="medium" name={officer.name} />}
              title={officer.name}
              meta={officer.title ?? undefined}
            />
          )}
        </Short>
      ) : null}
    </div>
  );
}

/** A list of rows, cut to `most` with how many are left. */
function Short<T>({
  rows,
  most = rows.length,
  empty,
  label,
  children,
}: {
  rows: readonly T[];
  most?: number;
  empty: string;
  label: string;
  children: (row: T, at: number) => ReactNode;
}) {
  if (rows.length === 0) return <EmptyLine line={empty} />;
  return (
    <>
      <Group aria-label={label}>{rows.slice(0, most).map(children)}</Group>
      <Rest count={rows.length - most} />
    </>
  );
}

function Rest({ count }: { count: number }) {
  return count > 0 ? (
    <p className="fr:m-0 fr:text-meta fr:text-text-muted">
      {WORDS.more(count)}
    </p>
  ) : null;
}

function Mark({ chapter }: { chapter: SchoolPageChapter }) {
  return (
    <ChapterMark
      name={chapter.name}
      text={chapter.mark_text}
      size="wide"
      tone="neutral"
    />
  );
}

/** The room a chapter's name and its two numbers ask for, in px. */
const CHAPTER_TABLE_WIDTH = 480;

/** Every chapter, its numbers in columns when they are shared and fit. */
function Chapters({
  chapters,
  most = chapters.length,
}: {
  chapters: NonNullable<SchoolPage["chapters"]>;
  most?: number;
}) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const counted = chapters.some((chapter) => chapter.interested !== null);
  const table = counted && (width === null || width >= CHAPTER_TABLE_WIDTH);
  return (
    <div ref={ref} className="fr:flex fr:min-w-0 fr:flex-col fr:gap-2">
      {table ? (
        <>
          <table aria-label={RECRUITMENT.chapters} className={TABLE_CLASS}>
            <thead>
              <tr>
                <TableHeader label={RECRUITMENT.chapter} />
                <TableHeader label={RECRUITMENT.interested} end />
                <TableHeader label={RECRUITMENT.joined} end />
              </tr>
            </thead>
            <tbody className={TABLE_BODY_CLASS}>
              {chapters.slice(0, most).map((chapter) => (
                <tr key={chapter.id} className={tableRowClass(false)}>
                  <TableCell wide>
                    <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-3">
                      <Mark chapter={chapter} />
                      <span className="fr:truncate fr:text-body fr:font-semibold">
                        {chapter.name}
                      </span>
                    </span>
                  </TableCell>
                  <TableCell end>{chapter.interested}</TableCell>
                  <TableCell end>{chapter.joined}</TableCell>
                </tr>
              ))}
            </tbody>
          </table>
          <Rest count={chapters.length - most} />
        </>
      ) : (
        <Short
          rows={chapters}
          most={most}
          empty={RECRUITMENT.noChapters}
          label={RECRUITMENT.chapters}
        >
          {(chapter) => (
            <Row
              key={chapter.id}
              lead={<Mark chapter={chapter} />}
              title={chapter.name}
              meta={schoolChapterLine(chapter)}
            />
          )}
        </Short>
      )}
    </div>
  );
}

/**
 * The room each column asks for, in px. The table is drawn when the ones
 * shared all fit; else each person is a row of two lines.
 */
const COLUMN_WIDTHS: Partial<Record<SchoolPiece, number>> = {
  names: 460,
  phones: 140,
  joined: 170,
  picks: 330,
};

function Candidates({ page, most }: { page: SchoolPage; most?: number }) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const people = page.candidates ?? [];
  const has = (piece: SchoolPiece) => page.pieces.includes(piece);
  const needs = page.pieces.reduce(
    (sum, piece) => sum + (COLUMN_WIDTHS[piece] ?? 0),
    0,
  );
  if (width !== null && width < needs) {
    return (
      <div ref={ref} className="fr:flex fr:min-w-0 fr:flex-col fr:gap-2">
        <Short
          rows={people}
          most={most}
          empty={WORDS.nobodyYet}
          label={RECRUITMENT.candidates}
        >
          {(person) => {
            const name = councilCandidateName(person);
            const lines = schoolCandidateLines(person);
            return (
              <Row
                key={person.id}
                lead={<Face size="medium" name={name} />}
                title={name}
                meta={lines.meta || undefined}
                detail={
                  // The school's own page on a phone, so nothing is cut off.
                  lines.contact || lines.picks ? (
                    <span className="fr:flex fr:flex-col fr:whitespace-normal fr:wrap-anywhere">
                      <span>{lines.contact}</span>
                      <span>{lines.picks}</span>
                    </span>
                  ) : undefined
                }
              />
            );
          }}
        </Short>
      </div>
    );
  }
  if (people.length === 0) {
    return (
      <div ref={ref}>
        <EmptyLine line={WORDS.nobodyYet} />
      </div>
    );
  }
  return (
    <div ref={ref} className="fr:flex fr:min-w-0 fr:flex-col fr:gap-2">
      <table aria-label={RECRUITMENT.candidates} className={TABLE_CLASS}>
        <thead>
          <tr>
            <TableHeader label={RECRUITMENT.name} />
            <TableHeader label={RECRUITMENT.classYear} />
            {has("phones") ? <TableHeader label={RECRUITMENT.phone} /> : null}
            {has("joined") ? <TableHeader label={RECRUITMENT.joined} /> : null}
            {has("picks") ? (
              <>
                <TableHeader label={RECRUITMENT.form} />
                <TableHeader label={RECRUITMENT.picked} />
              </>
            ) : null}
            <TableHeader label={RECRUITMENT.signedUp} end />
          </tr>
        </thead>
        <tbody className={TABLE_BODY_CLASS}>
          {people.slice(0, most).map((person) => (
            <CandidateRow key={person.id} person={person} has={has} />
          ))}
        </tbody>
      </table>
      <Rest count={people.length - (most ?? people.length)} />
    </div>
  );
}

function CandidateRow({
  person,
  has,
}: {
  person: SchoolPageCandidate;
  has: (piece: SchoolPiece) => boolean;
}) {
  const name = councilCandidateName(person);
  const [form, ...otherForms] = person.forms ?? [];
  const [joined, ...alsoJoined] = person.joined ?? [];
  const picked = person.picked ?? [];
  return (
    <tr className={tableRowClass(false)}>
      <TableCell wide>
        <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-3">
          <Face size="medium" name={name} />
          <span className="fr:flex fr:min-w-0 fr:flex-col">
            <span className="fr:truncate fr:text-body fr:font-semibold">
              {name}
            </span>
            {person.school_email ? (
              <span className="fr:truncate fr:text-meta fr:text-text-muted">
                {person.school_email}
              </span>
            ) : null}
          </span>
        </span>
      </TableCell>
      <TableCell muted>
        {person.class_year ?? <TableNothing label={RECRUITMENT.noneGiven} />}
      </TableCell>
      {has("phones") ? (
        <TableCell muted>
          {schoolPhone(person) ?? (
            <TableNothing label={RECRUITMENT.noneGiven} />
          )}
        </TableCell>
      ) : null}
      {has("joined") ? (
        <TableCell>
          {joined ? (
            <Named mark={<Mark chapter={joined} />} more={alsoJoined.length}>
              {joined.name}
            </Named>
          ) : (
            <TableNothing label={WORDS.notJoined} />
          )}
        </TableCell>
      ) : null}
      {has("picks") ? (
        <>
          <TableCell>
            {form ? (
              <Named more={otherForms.length}>{schoolFormName(form)}</Named>
            ) : (
              <TableNothing label={RECRUITMENT.noForm} />
            )}
          </TableCell>
          <TableCell>
            {picked.length > 0 ? (
              <span className="fr:flex fr:items-center fr:gap-1">
                <span className="fr:sr-only">
                  {picked.map((chapter) => chapter.name).join(", ")}
                </span>
                {picked.slice(0, MARKS_SHOWN).map((chapter, at) => (
                  <Mark key={at} chapter={chapter} />
                ))}
                {picked.length > MARKS_SHOWN ? (
                  <More count={picked.length - MARKS_SHOWN} />
                ) : null}
              </span>
            ) : (
              <TableNothing label={RECRUITMENT.nonePicked} />
            )}
          </TableCell>
        </>
      ) : null}
      <TableCell muted end>
        {councilSignedUpDay(person)}
      </TableCell>
    </tr>
  );
}

/** How many chapters' marks a row draws before it counts the rest. */
const MARKS_SHOWN = 3;

function More({ count }: { count: number }) {
  return <span className="fr:text-meta fr:text-text-faint">{`+${count}`}</span>;
}

function Named({
  mark,
  more,
  children,
}: {
  mark?: ReactNode;
  more: number;
  children: string;
}) {
  return (
    <span className="fr:flex fr:items-center fr:gap-2">
      {mark}
      <span className="fr:max-w-board-column fr:truncate">{children}</span>
      {more > 0 ? <More count={more} /> : null}
    </span>
  );
}
