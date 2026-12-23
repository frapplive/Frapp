import { STUDY_HOURS_WORDS as WORDS } from "@repo/hooks/study-hours";
import type { useTakeOffStudy } from "@repo/hooks/study-hours-page";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

/**
 * Asks before a solo study session comes off (#8758): the member's own from
 * their Hours page, or anyone's from whoever manages study hours.
 */
export function TakeOffStudyDialog({
  off,
}: {
  off: ReturnType<typeof useTakeOffStudy>;
}) {
  return (
    <Dialog
      open={off.asked !== null}
      track="Take off study hours?"
      title={WORDS.takeOffTitle(off.asked?.length ?? "")}
      line={WORDS.takeOffLine}
      onClose={off.close}
      actions={
        <>
          <Button size="base" label={WORDS.cancel} onPress={off.close} />
          <Button
            variant="danger"
            size="base"
            label={WORDS.takeOff}
            pending={off.pending}
            onPress={off.confirm}
          />
        </>
      }
    />
  );
}
