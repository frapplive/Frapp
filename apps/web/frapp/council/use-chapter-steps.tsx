"use client";

import type { ReactNode } from "react";
import { useCouncilChapterSteps } from "@repo/hooks";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { tellAs } from "@repo/ui/web/toast";
import { CONTROL_WORDS } from "@repo/validation";
import { ChapterEmailDialog } from "./chapter-email-dialog";

const tell = tellAs("chapters-page: line");

/**
 * What a council's officer does with a chapter, for its row and its own page,
 * and the questions a step asks first. Each step is the phone's too
 * (`useCouncilChapterSteps`).
 */
export function useChapterSteps(on: {
  held: boolean;
  /** A step took this chapter off the list. */
  onEnded: (chapterId: string) => void;
}): {
  steps: ReturnType<typeof useCouncilChapterSteps>;
  questions: ReactNode;
} {
  const steps = useCouncilChapterSteps({ ...on, tell });
  const { asking } = steps;
  return {
    steps,
    questions: (
      <>
        <Dialog
          track="chapters-page: title"
          open={asking !== null}
          onOpenChange={(open) => !open && steps.dismiss()}
          title={asking ? asking.words.title(asking.name) : ""}
          actions={
            <>
              <Button label={CONTROL_WORDS.cancel} onClick={steps.dismiss} />
              <Button
                label={asking?.words.confirm ?? ""}
                variant="danger"
                track="Confirm chapter step"
                onClick={steps.confirm}
              />
            </>
          }
        />
        <ChapterEmailDialog form={steps.email} />
      </>
    ),
  };
}
