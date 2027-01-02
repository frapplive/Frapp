"use client";

import { localIsoDate } from "@repo/formatting";
import { RUSH_BOARD_WORDS } from "@repo/hooks";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { SkeletonRecord } from "@repo/ui/web/skeleton";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { ProspectPane } from "./prospect-pane";
import { useProspectMoves } from "./use-prospect-moves";
import { useRecruitmentReads } from "./use-recruitment-reads";

/**
 * One prospect, at `/rush?prospect=<id>` (#7474, #7475), over whatever page
 * they were opened from: Recruitment, a chat card, the bell. One the read in
 * hand doesn't hold is read again once before they are called gone (#4084).
 */
export function ProspectPage({ prospectId }: { prospectId: string }) {
  const { access, pipeline, data, trouble } = useRecruitmentReads();
  const { move, question } = useProspectMoves();
  const candidate = data?.candidates.find(({ id }) => id === prospectId);
  const gone = useGoneAfterRecheck(prospectId, pipeline, (read, id) =>
    read.candidates.some((each) => each.id === id),
  );
  if (data && candidate) {
    return (
      <>
        <ProspectPane
          candidate={candidate}
          stages={data.stages}
          tags={data.tags}
          access={access}
          staleDays={data.stale_days}
          today={localIsoDate(new Date())}
          onMove={move}
        />
        {question}
      </>
    );
  }
  const missing =
    trouble ??
    (data && gone ? <EmptyLine line={RUSH_BOARD_WORDS.gone} /> : null);
  return (
    <Pane>
      {/* Their own card says the name, so it is hidden until there is none. */}
      <PaneHeader title={RUSH_BOARD_WORDS.record} titleHidden={!missing} />
      <PaneBody>
        {missing ?? <SkeletonRecord label={RUSH_BOARD_WORDS.loading} />}
      </PaneBody>
    </Pane>
  );
}
