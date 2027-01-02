"use client";

import type { ReactNode } from "react";
import {
  RUSH_BOARD_WORDS,
  rushPipelineAccess,
  useCurrentChapter,
  useMyPermissions,
  useRushPipeline,
} from "@repo/hooks";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { useChapterModules } from "../chat/chapter-modules";

/**
 * Whether the viewer may open Recruitment, for the page and for each thing
 * that opens from it: the `rush` module on, plus `members:view` and
 * `rush:view`, the rule that draws More's row (`shellPlaces`).
 */
export function useRecruitmentAccess() {
  const chapter = useCurrentChapter();
  /** The chapter's own word for it: Rush, Recruitment, Intake. */
  const term = vocab("recruitment", memberViewVocabulary(chapter.data));
  const permissions = useMyPermissions();
  const access = rushPipelineAccess(permissions.data?.permissions);
  const modules = useChapterModules();
  const moduleOn = modules.status === "ready" && modules.isEnabled("rush");

  /** Why nothing of it can be shown, `null` while it can or may yet. */
  let trouble: ReactNode = null;
  if (modules.status === "offline" || modules.status === "error") {
    trouble = (
      <ErrorCard
        title={RUSH_BOARD_WORDS.cantOpen(term)}
        onRetry={modules.retry}
      />
    );
  } else if (permissions.isError && !permissions.data) {
    trouble = (
      <ErrorCard
        title={RUSH_BOARD_WORDS.cantOpen(term)}
        error={permissions.error}
        onRetry={() => void permissions.refetch()}
      />
    );
  } else if (modules.status === "ready" && permissions.data) {
    if (!moduleOn) trouble = <EmptyLine line={RUSH_BOARD_WORDS.off(term)} />;
    else if (!access.view) {
      trouble = <EmptyLine line={RUSH_BOARD_WORDS.cantSee(term)} />;
    }
  }
  return { term, access, opens: access.view && moduleOn, trouble };
}

/** The same, with its stages, tags and prospects. */
export function useRecruitmentReads() {
  const { term, access, opens, trouble } = useRecruitmentAccess();
  const pipeline = useRushPipeline({ enabled: opens });
  const data = opens ? pipeline.data : undefined;
  return {
    term,
    access,
    opens,
    pipeline,
    data,
    trouble:
      opens && !data && pipeline.isError ? (
        <ErrorCard
          title={RUSH_BOARD_WORDS.cantLoad}
          error={pipeline.error}
          retrying={pipeline.isFetching}
          onRetry={() => void pipeline.refetch()}
        />
      ) : (
        trouble
      ),
  };
}
