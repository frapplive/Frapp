"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { localIsoDate } from "@repo/formatting";
import {
  RUSH_BOARD_WORDS,
  RUSH_MOVE_WORDS,
  rushOpenProspectCount,
  rushPipelineAccess,
  useCurrentChapter,
  useMyPermissions,
  useRushMoveRequest,
  useRushPipeline,
  type RushPipelineCandidate,
  type RushStage,
} from "@repo/hooks";
import { useListLayout } from "@repo/hooks/list-layout";
import { errorCopy } from "@repo/hooks/error-copy";
import { matchesWordStarts } from "@repo/hooks/fuzzy-match";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import { PLACEHOLDER_LINE } from "@repo/validation";
import { useChapterModules, usePaidWriteHold } from "../chat/chapter-modules";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { Button } from "../ui/button";
import { NewButton, PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { ViewSwitch } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { Board } from "./board";
import { AddProspectDialog, ClosedReasonDialog } from "./dialogs";

type View = "board" | "list" | "summary" | "signups";

const VIEWS = [
  { value: "board", label: RUSH_BOARD_WORDS.board },
  { value: "list", label: RUSH_BOARD_WORDS.list },
  { value: "summary", label: RUSH_BOARD_WORDS.summary },
  { value: "signups", label: RUSH_BOARD_WORDS.signups },
] as const satisfies readonly { value: View; label: string }[];

/**
 * Recruitment in the new look (#6457, step 3G1 #7360): under More on web,
 * named in the chapter's own word (Rush, Recruitment, Intake), with Board,
 * List, Summary and Sign-ups in the header (R14Board). Board is built here;
 * the others come in 3G2 and 3G6.
 *
 * Board and List are remembered on each device, as today
 * (`@repo/hooks/list-layout`), and Board is where a member lands the first
 * time: Paul left "what a member sees first" open on 11-30 and said he would
 * not ask again until he raises it, so today's default stands. Summary and
 * Sign-ups are looks at the whole pipeline, not layouts, so they aren't kept.
 *
 * The page's reads need the `rush` module on, plus `members:view` and
 * `rush:view`, the same rule that draws More's row (`shellPlaces`); without
 * them the page says why in one line.
 */
export function RecruitmentPage() {
  const router = useRouter();
  const page = shellPage(PLACE_PATHS.recruitment);
  const chapter = useCurrentChapter();
  const term = vocab("recruitment", memberViewVocabulary(chapter.data));
  const permissionsRead = useMyPermissions();
  const access = rushPipelineAccess(permissionsRead.data?.permissions);
  const modules = useChapterModules();
  const moduleOn = modules.status === "ready" && modules.isEnabled("rush");
  const pipeline = useRushPipeline({ enabled: access.view && moduleOn });
  const hold = usePaidWriteHold();
  const [layout, setLayout] = useListLayout("rush");
  const [look, setLook] = useState<"summary" | "signups" | null>(null);
  const view: View = look ?? (layout === "grid" ? "board" : "list");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const mover = useRushMoveRequest<RushStage>({
    onError: (candidate, error) =>
      toast({
        line: `${RUSH_MOVE_WORDS.failed(candidate.display_name)}. ${errorCopy(error)}`,
      }),
  });
  const today = localIsoDate(new Date());

  const onClose = () => router.push(CHAT_PATH);
  const setView = (next: View) => {
    if (next === "board" || next === "list") {
      setLook(null);
      setLayout(next === "board" ? "grid" : "list");
    } else {
      setLook(next);
    }
  };

  const ready =
    permissionsRead.data !== undefined && modules.status === "ready";
  const data = pipeline.data;
  let body;
  if (modules.status === "offline" || modules.status === "error") {
    body = (
      <ErrorCard
        title={RUSH_BOARD_WORDS.cantOpen(term)}
        onRetry={modules.retry}
      />
    );
  } else if (permissionsRead.isError && !permissionsRead.data) {
    body = (
      <ErrorCard
        title={RUSH_BOARD_WORDS.cantOpen(term)}
        error={permissionsRead.error}
        onRetry={() => void permissionsRead.refetch()}
      />
    );
  } else if (!ready) {
    body = <BoardSkeleton />;
  } else if (!moduleOn) {
    body = <EmptyLine>{RUSH_BOARD_WORDS.off(term)}</EmptyLine>;
  } else if (!access.view) {
    body = <EmptyLine>{RUSH_BOARD_WORDS.cantSee(term)}</EmptyLine>;
  } else if (!data) {
    body = pipeline.isError ? (
      <ErrorCard
        title={RUSH_BOARD_WORDS.cantLoad}
        error={pipeline.error}
        retrying={pipeline.isFetching}
        onRetry={() => void pipeline.refetch()}
      />
    ) : (
      <BoardSkeleton />
    );
  } else if (view !== "board") {
    body = <EmptyLine>{PLACEHOLDER_LINE}</EmptyLine>;
  }

  const candidates: readonly RushPipelineCandidate[] = data?.candidates ?? [];
  const typed = query.trim();
  const shown = typed
    ? candidates.filter((c) => matchesWordStarts(c.display_name, typed))
    : candidates;
  const open = data ? rushOpenProspectCount(data.stages, candidates) : 0;
  const working = data !== undefined && body === undefined;

  return (
    <Pane>
      <PaneHeader
        title={term}
        meta={data ? RUSH_BOARD_WORDS.counts(open, candidates.length - open) : undefined}
        views={
          access.view && moduleOn ? (
            <ViewSwitch
              label={RUSH_BOARD_WORDS.views}
              views={VIEWS}
              value={view}
              onChange={setView}
            />
          ) : undefined
        }
        search={
          working && candidates.length > 0
            ? {
                value: query,
                onChange: setQuery,
                placeholder: RUSH_BOARD_WORDS.search,
              }
            : undefined
        }
        action={
          access.add && moduleOn ? (
            <NewButton
              thing={RUSH_BOARD_WORDS.prospect}
              unmet={hold.hold}
              onClick={() => setAdding(true)}
            />
          ) : undefined
        }
        onClose={page.closes ? onClose : undefined}
      />
      <PaneBody>
        {body ??
          (data ? (
            <>
              {/* Closed prospects aren't on the board, so a search that
                  finds only them finds nobody here. */}
              {typed && rushOpenProspectCount(data.stages, shown) === 0 ? (
                <EmptyLine>{RUSH_BOARD_WORDS.noMatch}</EmptyLine>
              ) : (
                <Board
                  stages={data.stages}
                  all={candidates}
                  shown={shown}
                  canMove={access.move && hold.hold === null}
                  viewResults={access.viewResults}
                  staleDays={data.stale_days}
                  today={today}
                  onMove={mover.request}
                  empty={
                    candidates.length === 0 ? (
                      <EmptyLine
                        action={
                          access.add ? (
                            <Button
                              size="small"
                              unmet={hold.hold}
                              onClick={() => setAdding(true)}
                            >
                              {RUSH_BOARD_WORDS.addOne}
                            </Button>
                          ) : undefined
                        }
                      >
                        {RUSH_BOARD_WORDS.none}
                      </EmptyLine>
                    ) : undefined
                  }
                />
              )}
            </>
          ) : null)}
      </PaneBody>
      {access.add ? (
        <AddProspectDialog open={adding} onOpenChange={setAdding} />
      ) : null}
      <ClosedReasonDialog
        // A new question opens on no answer.
        key={
          mover.asking
            ? `${mover.asking.candidate.id}:${mover.asking.stages[0]?.key}`
            : "none"
        }
        asking={mover.asking}
        onCancel={mover.cancel}
        onConfirm={mover.confirm}
      />
    </Pane>
  );
}

function BoardSkeleton() {
  return (
    <Skeleton label={RUSH_BOARD_WORDS.loading}>
      <SkeletonRow lead="none" />
      <SkeletonRow lead="none" />
      <SkeletonRow lead="none" />
    </Skeleton>
  );
}
