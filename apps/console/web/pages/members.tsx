import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router";

import { Chip } from "../kit/chip.js";
import { Failed } from "../kit/failed.js";
import { Icon } from "../kit/icon.js";
import { PageHeader } from "../kit/page-header.js";
import { Row } from "../kit/row.js";
import { Section } from "../kit/section.js";
import { StatusMark } from "../kit/status-mark.js";
import { Link } from "../link.js";
import { queryOf } from "../query.js";
import { MEMBERS_PATH, MEMBERS_READ, type MembersChapter, type MembersData } from "../routes.js";

/** A section of more chapters than this is one row each, but for a `whole` one, and shows this many until all are asked for. */
const ROWS_FIRST = 5;
/** Nothing announces a new count, so a page left open asks again: one that says all is well must not be yesterday's. */
const ASK_AGAIN_MS = 10 * 60_000;
/** The bars' height in pixels, their numbers' over them, and what is left between two in percent of the width; members.css says the same height. */
const BARS = { height: 64, number: 16, gap: 1.8 };

/** How many people did something each week: a school break in grey, and a week with too few days to compare paler. */
function Weeks({ weeks }: { weeks: NonNullable<MembersChapter["weeks"]> }) {
  const slot = (100 + BARS.gap) / weeks.bars.length;
  const most = Math.max(1, ...weeks.bars.map((bar) => bar.people));
  // Three digits are as wide as one of twelve bars, so every other bar has its number then, the last one among them.
  const numbered = (index: number) => most < 100 || weeks.bars.length <= 8 || (weeks.bars.length - index) % 2 === 1;
  return (
    <div className="mbw">
      <svg className="k2" role="img" aria-label={weeks.said}>
        {weeks.bars.map((bar, index) => {
          // A week with nobody still has its line.
          const height = 2 + (bar.people / most) * (BARS.height - BARS.number - 2);
          return (
            <g key={bar.week} className={bar.off ? "off" : bar.partial ? "so" : undefined}>
              <rect x={`${slot * index}%`} y={BARS.height - height} width={`${slot - BARS.gap}%`} height={height} rx={2} />
              {numbered(index) ? (
                <text x={`${slot * index + (slot - BARS.gap) / 2}%`} y={BARS.height - height - 4} textAnchor="middle">
                  {bar.people}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <span className="mbx">
        <span>{weeks.from}</span>
        {weeks.bars.some((bar) => bar.off) ? <span>gray: break</span> : null}
        <span>{weeks.to}</span>
      </span>
    </div>
  );
}

/** What there is to know of a chapter, under its name. */
function About({ chapter, named }: { chapter: MembersChapter; named: boolean }) {
  return (
    <div className="mbc" tabIndex={named ? -1 : undefined}>
      <div>
        {named ? (
          <>
            <h3>
              {chapter.name}
              {chapter.chip ? <Chip>{chapter.chip}</Chip> : null}
            </h3>
            <p className="mt">{chapter.sub}</p>
          </>
        ) : null}
        {chapter.big ? <p className="big">{chapter.big}</p> : null}
        {chapter.lines.length ? (
          <ul>
            {chapter.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : null}
      </div>
      {chapter.weeks ? <Weeks weeks={chapter.weeks} /> : null}
    </div>
  );
}

/** A chapter as one row, which opens on the rest where there is any. */
function Folded({ chapter }: { chapter: MembersChapter }) {
  const name = (
    <>
      {chapter.name} {chapter.chip ? <Chip>{chapter.chip}</Chip> : null}
    </>
  );
  if (!chapter.big && !chapter.lines.length) return <Row title={name} detail={chapter.sub} />;
  return (
    <details className="mbf">
      <summary className="r">
        <span className="bx">
          <span className="tt">{name}</span>
          <span className="mt">{chapter.sub}</span>
        </span>
        {chapter.end ? <b title={chapter.big ?? undefined}>{chapter.end}</b> : null}
        <Icon name="open" />
      </summary>
      <About chapter={chapter} named={false} />
    </details>
  );
}

/** One section's chapters, the first few until all are asked for (`all`). The link that asks goes then, so the keyboard goes on from the first chapter it brought. */
function Chapters({ section: { key, title, whole, chapters }, all }: { section: MembersData["sections"][number]; all: boolean }) {
  const many = chapters.length > ROWS_FIRST;
  const cut = many && !all;
  const list = useRef<HTMLDivElement>(null);
  const wasCut = useRef(cut);
  useEffect(() => {
    if (wasCut.current && all) list.current?.querySelectorAll<HTMLElement>(".mbf > summary, .mbc[tabindex]")[ROWS_FIRST]?.focus({ preventScroll: true });
    wasCut.current = cut;
  }, [cut, all]);
  return (
    <div className="st" ref={list}>
      <Section title={title}>
        {(cut ? chapters.slice(0, ROWS_FIRST) : chapters).map((chapter) =>
          many && !whole ? <Folded key={chapter.key} chapter={chapter} /> : <About key={chapter.key} chapter={chapter} named />,
        )}
      </Section>
      {cut ? (
        <p className="note">
          <Link to={`${MEMBERS_PATH}?all=${key}`} stay>
            Show all {chapters.length}
          </Link>
        </p>
      ) : null}
    </div>
  );
}

/**
 * Members › Chapters: whether the numbers can be trusted now, then each chapter, the one that needs a person first, then
 * the free places. Every word comes from the server (src/http/members-data.ts). `?all=` names the section that shows its
 * chapters past the first few, so Back closes them again.
 */
export function MembersPage() {
  const [search] = useSearchParams();
  const { data, isError } = useQuery({ ...queryOf<MembersData>(MEMBERS_READ), refetchInterval: ASK_AGAIN_MS });
  useEffect(() => {
    document.title = "Chapters · Members · Frapp Console";
  }, []);
  const all = search.get("all");

  return (
    <>
      <PageHeader title="Members" tabs={[{ label: "Chapters", to: MEMBERS_PATH }]} current={MEMBERS_PATH} />
      <div className="col mb">
        <Failed failed={isError} />
        {data ? (
          <div className="grp">
            <Row mark={<StatusMark symbol={data.line.symbol} word={data.line.word} />} title={data.line.title} detail={data.line.detail} />
          </div>
        ) : null}
        {data?.sections.map((section) => (
          <Chapters key={section.key} section={section} all={all === section.key} />
        ))}
        {data?.places ? (
          <Section title="Places">
            <Row title={data.places.title} detail={data.places.detail} />
          </Section>
        ) : null}
      </div>
    </>
  );
}
