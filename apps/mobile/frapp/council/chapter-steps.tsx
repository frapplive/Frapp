import type { useCouncilChapterSteps } from "@repo/hooks";
import { CONTROL_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";

type Steps = ReturnType<typeof useCouncilChapterSteps>;

/** Asked before a step that takes something away. */
export function ChapterStepDialog({ steps }: { steps: Steps }) {
  const { asking } = steps;
  return (
    <Dialog
      track="chapters-screen: title"
      open={asking !== null}
      onClose={steps.dismiss}
      title={asking ? asking.words.title(asking.name) : ""}
      actions={
        <>
          <Button
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={steps.dismiss}
          />
          <Button
            variant="danger"
            label={asking?.words.confirm ?? ""}
            track="Confirm chapter step"
            onPress={steps.confirm}
          />
        </>
      }
    />
  );
}
