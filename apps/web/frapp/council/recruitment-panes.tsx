"use client";

import {
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilCandidateHead,
  councilCandidateName,
  councilChapterFacts,
  councilClassLine,
  councilFormName,
  councilFormWhen,
  councilLegalName,
  councilMarkedChapters,
  type CouncilCandidate,
  type CouncilChapterCounts,
} from "@repo/hooks/council-recruitment";
import { useMemberAvatarPaint } from "@repo/hooks/member-avatar-paint";
import { useCouncilCandidatePhone } from "@repo/hooks/use-council-recruitment";
import { Button, ButtonLink } from "@repo/ui/web/button";
import { ChapterMark, markOf } from "@repo/ui/web/chapter-mark";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { Face } from "@repo/ui/web/face";
import { FactRow, Facts } from "@repo/ui/web/fact";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Group } from "@repo/ui/web/group";
import { Link } from "@repo/ui/web/page-move";
import { Plate, PlateRow } from "@repo/ui/web/plate";
import { pressAttributes } from "@repo/ui/web/press-name";
import { OpenedProspect } from "@repo/ui/web/prospect";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { errorToast } from "@repo/ui/web/toast";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { cn } from "../ui/cn";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import {
  candidateAddress,
  recruitingChapterAddress,
} from "./recruitment-address";
import type { ChaptersById } from "./recruitment-tables";

type InSeason = {
  /** The season it is read in, which it says while its card gives way. */
  season: string | undefined;
  /** That season where it was asked for by name, which its links keep. */
  asked: string | null;
};

/**
 * One candidate on the council's list: their card, the chapters they picked
 * and joined, each of which opens, and how to reach them. The council reads;
 * what a chapter thinks of them stays the chapter's.
 */
export function CandidatePane({
  candidate,
  chapters,
  canReveal,
  season,
  asked,
}: InSeason & {
  candidate: CouncilCandidate;
  chapters: ChaptersById;
  /** May see a phone number (`council:recruitment_manage`). */
  canReveal: boolean;
}) {
  const head = councilCandidateHead(candidate);
  const paint = useMemberAvatarPaint();
  return (
    <Pane aria-label={head.name}>
      <PaneHeader
        title={WORDS.candidate}
        action={
          <ButtonLink
            label={WORDS.email}
            track="Email candidate"
            variant="main"
            href={`mailto:${candidate.school_email}`}
          />
        }
      />
      <PaneBody className="fr:gap-6">
        <OpenedProspect {...head} tint={paint(candidate.id, null).text} />
        <Marked
          title={WORDS.picks}
          ids={candidate.chapter_ids}
          chapters={chapters}
          asked={asked}
          none={WORDS.nonePicked}
        />
        <Marked
          title={WORDS.joined}
          ids={candidate.joined_chapter_ids}
          chapters={chapters}
          asked={asked}
        />
        <Contact
          candidate={candidate}
          chapters={chapters}
          canReveal={canReveal}
          season={season}
        />
      </PaneBody>
    </Pane>
  );
}

/** Chapters by name, two to a line where there is room. */
function Marked({
  title,
  ids,
  chapters,
  asked,
  none,
}: {
  title: string;
  ids: readonly string[];
  chapters: ChaptersById;
  asked: InSeason["asked"];
  /** What it says with none. Without it, it isn't there. */
  none?: string;
}) {
  if (ids.length === 0 && !none) return null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader title={title} count={ids.length || undefined} />
      {ids.length === 0 ? (
        <EmptyLine line={none!} />
      ) : (
        <div className="fr:@container">
          <ul className="fr:m-0 fr:grid fr:list-none fr:grid-cols-2 fr:gap-2.5 fr:p-0 fr:@max-property-fold:grid-cols-1">
            {councilMarkedChapters(ids, chapters).map((chapter) => (
              <li key={chapter.chapter_id} className="fr:flex fr:min-w-0">
                <Link
                  href={recruitingChapterAddress(chapter.chapter_id, asked)}
                  {...pressAttributes("Open chapter")}
                  className={cn(
                    "fr:flex fr:min-w-0 fr:flex-1 fr:items-center fr:gap-3 fr:rounded-group fr:bg-raised fr:p-3 fr:text-label fr:text-text fr:no-underline fr:hover:bg-fill-hover",
                    FOCUS_CLASS,
                  )}
                >
                  <ChapterMark {...markOf(chapter)} size="wide" />
                  <span className="fr:min-w-0 fr:break-words">
                    {chapter.name}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** The forms they filled out, and how to reach them. */
function Contact({
  candidate,
  chapters,
  canReveal,
  season,
}: {
  candidate: CouncilCandidate;
  chapters: ChaptersById;
  canReveal: boolean;
  season: InSeason["season"];
}) {
  const legal = councilLegalName(candidate);
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader title={WORDS.contact} />
      <Facts label={WORDS.contact}>
        {season ? <FactRow label={WORDS.seasonLabel} value={season} /> : null}
        {candidate.forms.length === 0 ? (
          <FactRow label={WORDS.form} value={WORDS.noForm} />
        ) : (
          candidate.forms.map((form) => (
            <FactRow
              key={form.chapter_id ?? "council"}
              label={WORDS.form}
              control={
                <span className="fr:min-w-0">
                  <span className="fr:block fr:text-body fr:break-words fr:text-text">
                    {councilFormName(form, chapters)}
                  </span>
                  <span className="fr:block fr:text-meta fr:text-text-muted">
                    {councilFormWhen(form)}
                  </span>
                </span>
              }
            />
          ))
        )}
        <FactRow
          label={WORDS.email}
          value={candidate.school_email}
          copy={{
            value: candidate.school_email,
            label: WORDS.copyEmail,
            failed: WORDS.copyFailed,
          }}
        />
        {canReveal ? <Phone candidate={candidate} /> : null}
        {legal ? <FactRow label={WORDS.legalName} value={legal} /> : null}
      </Facts>
    </section>
  );
}

/** The number, once asked for: every look is logged by the API. */
function Phone({ candidate }: { candidate: CouncilCandidate }) {
  const reveal = useCouncilCandidatePhone(candidate.id, (line) =>
    errorToast({ line, track: "council-recruitment: phone failed" }),
  );
  if (reveal.phone || !candidate.has_phone) {
    return (
      <FactRow label={WORDS.phone} value={reveal.phone ?? WORDS.noPhone} />
    );
  }
  return (
    <FactRow
      label={WORDS.phone}
      control={
        <Button
          label={WORDS.show}
          size="small"
          track="Show phone"
          says={WORDS.showPhone(councilCandidateName(candidate))}
          pending={reveal.pending}
          onClick={reveal.show}
        />
      }
    />
  );
}

/**
 * One chapter on the council's list: how many picked it, got a bid and
 * joined, on its own color, then who they are. A row opens the candidate.
 */
export function ChapterPane({
  chapter,
  candidates,
  ended,
  season,
  asked,
}: InSeason & {
  chapter: CouncilChapterCounts;
  ended: boolean;
  /** Everyone who picked it, in the page's order. */
  candidates: readonly CouncilCandidate[];
}) {
  const paint = useMemberAvatarPaint();
  return (
    <Pane aria-label={chapter.name}>
      <PaneHeader title={WORDS.chapter} />
      <PaneBody className="fr:gap-6">
        <Plate
          color={chapter.color}
          name={chapter.name}
          lead={
            <ChapterMark {...markOf(chapter)} size="bare" on={chapter.color} />
          }
        >
          {season ? (
            <PlateRow label={WORDS.seasonLabel} value={season} />
          ) : null}
          {councilChapterFacts(chapter, ended).map((fact) => (
            <PlateRow key={fact.label} {...fact} />
          ))}
        </Plate>
        {candidates.length === 0 ? (
          <EmptyLine line={WORDS.nobodyPicked} />
        ) : (
          <Group>
            {candidates.map((candidate) => {
              const name = councilCandidateName(candidate);
              const joined = candidate.joined_chapter_ids.includes(
                chapter.chapter_id,
              );
              return (
                <Row
                  key={candidate.id}
                  lead={
                    <Face
                      size="medium"
                      name={name}
                      tint={paint(candidate.id, null)}
                    />
                  }
                  title={name}
                  meta={councilClassLine(candidate) ?? undefined}
                  track="Open candidate"
                  href={candidateAddress(candidate.id, asked)}
                  trailing={
                    joined ? (
                      <StatusSymbol status="done" word={WORDS.joined} />
                    ) : undefined
                  }
                />
              );
            })}
          </Group>
        )}
      </PaneBody>
    </Pane>
  );
}
