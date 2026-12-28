"use client";

import type { ReactNode } from "react";
import {
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilCandidateName,
  councilChapterStats,
  councilFormName,
  councilFormsLine,
  councilFormWhen,
  councilLegalName,
  councilSignedUpLine,
  type CouncilCandidate,
  type CouncilChapterCounts,
} from "@repo/hooks/council-recruitment";
import { useCouncilCandidatePhone } from "@repo/hooks/use-council-recruitment";
import { Button } from "@repo/ui/web/button";
import { Face } from "@repo/ui/web/face";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { errorToast } from "@repo/ui/web/toast";
import {
  FormMark,
  JoinedMark,
  MemberMark,
  StatLine,
  type ChaptersById,
} from "./recruitment-tables";
import { CopyButton } from "@repo/ui/web/copy-button";

type Beside = {
  onClose: () => void;
  /** In a narrow window the pane takes the page, with a crumb back. */
  back?: { to: string; onBack: () => void };
};

/**
 * One candidate beside the council's list (board rc-3): every form they
 * filled out and where from, the chapters they picked, how to reach them,
 * and the chapter they joined. The council reads; what a chapter thinks of
 * them stays the chapter's.
 */
export function CandidatePane({
  candidate,
  chapters,
  canReveal,
  onClose,
  back,
}: Beside & {
  candidate: CouncilCandidate;
  chapters: ChaptersById;
  /** May see a phone number (`council:recruitment_manage`). */
  canReveal: boolean;
}) {
  const name = councilCandidateName(candidate);
  const legal = councilLegalName(candidate);
  const chapterList = (ids: readonly string[]) => (
    <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2 fr:p-0">
      {ids.map((id) => (
        <li key={id} className="fr:flex fr:min-w-0 fr:items-center fr:gap-2.5">
          <MemberMark chapter={chapters.get(id)} />
          <span className="fr:min-w-0 fr:break-words">
            {chapters.get(id)?.name ?? WORDS.formerChapter}
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <Pane width="fill" aria-label={name}>
      <PaneHeader
        title={name}
        meta={councilSignedUpLine(candidate)}
        stacked
        lead={back ? undefined : <Face size="medium" name={name} />}
        back={back}
        onClose={back ? undefined : onClose}
      />
      <PaneBody>
        {back ? (
          <Who
            lead={<Face size="medium" name={name} />}
            name={name}
            meta={councilSignedUpLine(candidate)}
          />
        ) : null}
        <dl className="fr:m-0 fr:shrink-0 fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised">
          <Fact label={WORDS.forms}>
            {candidate.forms.length > 0 ? (
              <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-3 fr:p-0">
                {candidate.forms.map((form) => (
                  <li
                    key={form.chapter_id ?? "council"}
                    className="fr:flex fr:min-w-0 fr:items-start fr:gap-2.5"
                  >
                    <FormMark form={form} chapters={chapters} />
                    <span className="fr:min-w-0">
                      <span className="fr:block fr:break-words">
                        {councilFormName(form, chapters)}
                      </span>
                      <span className="fr:block fr:text-meta fr:text-text-muted">
                        {councilFormWhen(form)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Quiet>{WORDS.noForm}</Quiet>
            )}
          </Fact>
          <Fact label={WORDS.chapters}>
            {candidate.chapter_ids.length > 0 ? (
              chapterList(candidate.chapter_ids)
            ) : (
              <Quiet>{WORDS.nonePicked}</Quiet>
            )}
          </Fact>
          <Fact label={WORDS.email}>
            <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-2">
              <span className="fr:min-w-0 fr:break-all">
                {candidate.school_email}
              </span>
              <span className="fr:-my-1">
                <CopyButton
                  value={candidate.school_email}
                  label={WORDS.copyEmail}
                  failed={WORDS.copyFailed}
                />
              </span>
            </span>
          </Fact>
          {canReveal ? (
            <Fact label={WORDS.phone}>
              {candidate.has_phone ? (
                <Phone candidate={candidate} name={name} />
              ) : (
                <Quiet>{WORDS.noPhone}</Quiet>
              )}
            </Fact>
          ) : null}
          {legal ? <Fact label={WORDS.legalName}>{legal}</Fact> : null}
          <Fact label={WORDS.classYear}>
            {candidate.class_year ?? <Quiet>{WORDS.noneGiven}</Quiet>}
          </Fact>
          <Fact label={WORDS.joined}>
            {candidate.joined_chapter_ids.length > 0 ? (
              chapterList(candidate.joined_chapter_ids)
            ) : (
              <Quiet>{WORDS.notYet}</Quiet>
            )}
          </Fact>
        </dl>
      </PaneBody>
    </Pane>
  );
}

/** The number, once asked for: every look is logged by the API. */
function Phone({
  candidate,
  name,
}: {
  candidate: CouncilCandidate;
  name: string;
}) {
  const reveal = useCouncilCandidatePhone(candidate.id, (line) =>
    errorToast({ line, track: "council-recruitment: phone failed" }),
  );
  return reveal.phone ? (
    <span className="fr:tabular-nums">{reveal.phone}</span>
  ) : (
    <span className="fr:-my-1 fr:flex">
      <Button
        label={WORDS.show}
        size="small"
        track="Show phone"
        says={WORDS.showPhone(name)}
        pending={reveal.pending}
        onClick={reveal.show}
      />
    </span>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fr:flex fr:min-h-row-compact fr:gap-4 fr:border-b fr:border-line fr:px-4 fr:py-3 fr:text-label fr:text-text fr:last:border-b-0">
      <dt className="fr:w-time-column fr:shrink-0 fr:text-text-muted">
        {label}
      </dt>
      <dd className="fr:m-0 fr:min-w-0 fr:flex-1">{children}</dd>
    </div>
  );
}

/**
 * Whose record it is, where the pane takes the page: its header is the crumb
 * back then, and names the page it leads to.
 */
function Who({
  lead,
  name,
  meta,
}: {
  lead: ReactNode;
  name: string;
  meta?: string;
}) {
  return (
    <div className="fr:flex fr:min-w-0 fr:items-center fr:gap-3">
      {lead}
      <div className="fr:min-w-0">
        {/* The header holds the page's heading for a screen reader. */}
        <p aria-hidden="true" className="fr:m-0 fr:break-words fr:text-title">
          {name}
        </p>
        {meta ? (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">{meta}</p>
        ) : null}
      </div>
    </div>
  );
}

function Quiet({ children }: { children: string }) {
  return <span className="fr:text-text-muted">{children}</span>;
}

/**
 * One chapter beside the council's list (board rc-5): how many picked it,
 * got a bid and joined, then who they are. A row opens the candidate.
 */
export function ChapterPane({
  chapter,
  candidates,
  chapters,
  ended,
  onOpen,
  onClose,
  back,
}: Beside & {
  chapter: CouncilChapterCounts;
  ended: boolean;
  /** Everyone who picked it, in the page's order. */
  candidates: readonly CouncilCandidate[];
  chapters: ChaptersById;
  onOpen: (id: string) => void;
}) {
  return (
    <Pane width="fill" aria-label={chapter.name}>
      <PaneHeader
        title={chapter.name}
        stacked
        lead={back ? undefined : <MemberMark chapter={chapter} />}
        back={back}
        onClose={back ? undefined : onClose}
      />
      <PaneBody>
        {back ? (
          <Who lead={<MemberMark chapter={chapter} />} name={chapter.name} />
        ) : null}
        <StatLine stats={councilChapterStats(chapter, ended)} />
        {candidates.length === 0 ? (
          <EmptyLine line={WORDS.nobodyPicked} />
        ) : (
          <Group>
            {candidates.map((candidate) => {
              const name = councilCandidateName(candidate);
              return (
                <Row
                  key={candidate.id}
                  lead={<Face size="medium" name={name} />}
                  title={name}
                  meta={councilFormsLine(candidate, chapters)}
                  track="Open candidate"
                  onOpen={() => onOpen(candidate.id)}
                  trailing={
                    candidate.joined_chapter_ids.includes(
                      chapter.chapter_id,
                    ) ? (
                      <JoinedMark />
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
