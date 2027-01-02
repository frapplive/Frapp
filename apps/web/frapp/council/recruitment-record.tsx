"use client";

import type { ReactNode } from "react";
import {
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilPicked,
  type CouncilMasterList,
} from "@repo/hooks/council-recruitment";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import { useCouncilRecruitmentSeason } from "@repo/hooks/use-council-recruitment-page";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { usePathname, useSearchParams } from "@repo/ui/web/page-move";
import { SkeletonRecord } from "@repo/ui/web/skeleton";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { recordAt } from "../shell/opens-as";
import { useShellAccess } from "../shell/use-shell-access";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { CouncilFormPage } from "./form-page";
import { CandidatePane, ChapterPane } from "./recruitment-panes";
import { councilRecruitmentTrouble } from "./recruitment-trouble";

const PARAMS = WEB_ADDRESS_PARAMS.councilRecruitment;

/**
 * What a council's Recruitment opens over a page (`shell/opens-as.ts`): a
 * candidate, a chapter's recruiting, or the council's own sign-up form. A
 * candidate and a chapter they picked go back and forth in one pane.
 */
export function CouncilRecruitmentRecord() {
  const params = useSearchParams();
  const record = recordAt(`${usePathname()}?${params}`);
  const id = record?.id ?? "";
  switch (record?.kind) {
    case "candidate":
      return <CandidatePage key={id} candidateId={id} />;
    case "recruiting-chapter":
      return <RecruitingChapterPage key={id} chapterId={id} />;
    case "council-form":
      return <CouncilFormPage />;
    default:
      return null;
  }
}

/** The season the record's address names, and whether `holds` finds it there. */
function useSeasonOf(
  id: string,
  holds: (list: CouncilMasterList, id: string) => boolean,
) {
  const { access } = useShellAccess();
  const page = useCouncilRecruitmentSeason(
    access,
    useSearchParams().get(PARAMS.season),
  );
  const gone = useGoneAfterRecheck(id, page.list, holds);
  return { ...page, trouble: councilRecruitmentTrouble(access, page), gone };
}

function CandidatePage({ candidateId }: { candidateId: string }) {
  const { data, chapters, canReveal, season, term, trouble, gone } =
    useSeasonOf(candidateId, (list, id) =>
      list.candidates.some((each) => each.id === id),
    );
  const candidate = data?.candidates.find(({ id }) => id === candidateId);
  return !trouble && candidate ? (
    <CandidatePane
      candidate={candidate}
      chapters={chapters}
      canReveal={canReveal}
      season={season?.term}
      asked={term}
    />
  ) : (
    <Missing title={WORDS.candidate} trouble={trouble}>
      {gone ? WORDS.gone : null}
    </Missing>
  );
}

function RecruitingChapterPage({ chapterId }: { chapterId: string }) {
  const { data, chapters, season, term, ended, trouble, gone } = useSeasonOf(
    chapterId,
    (list, id) => list.chapters.some((each) => each.chapter_id === id),
  );
  const chapter = chapters.get(chapterId);
  return !trouble && data && chapter ? (
    <ChapterPane
      chapter={chapter}
      candidates={councilPicked(data.candidates, chapterId, ended)}
      ended={ended}
      season={season?.term}
      asked={term}
    />
  ) : (
    <Missing title={WORDS.chapter} trouble={trouble}>
      {gone ? WORDS.chapterGone : null}
    </Missing>
  );
}

/** In the record's place while it loads, or why it isn't there. */
function Missing({
  title,
  trouble,
  children: gone,
}: {
  title: string;
  trouble: ReactNode;
  children: string | null;
}) {
  return (
    <Pane>
      <PaneHeader title={title} />
      <PaneBody>
        {trouble ??
          (gone ? (
            <EmptyLine line={gone} />
          ) : (
            <SkeletonRecord label={WORDS.loading} />
          ))}
      </PaneBody>
    </Pane>
  );
}
