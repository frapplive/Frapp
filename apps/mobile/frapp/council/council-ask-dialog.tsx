import type { useCouncilAsk } from "@repo/hooks";
import {
  CONTROL_WORDS,
  COUNCIL_ASK_WORDS,
  SCHOOL_STEP_COPY,
  schoolEmailPlaceholder,
} from "@repo/validation";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { EmailCodeSheet } from "../ui/email-code-sheet";

/**
 * Asking to join a council (#8916): web's
 * `apps/web/frapp/council/council-ask-dialog.tsx` on the phone.
 */
export function CouncilAskDialog({
  join: { asking, close, ask, form },
}: {
  join: ReturnType<typeof useCouncilAsk>;
}) {
  return (
    <>
      <Dialog
        open={asking !== null && !asking.needsEmail}
        onClose={close}
        track="Ask to join a council"
        title={asking?.title ?? ""}
        line={asking?.line}
        actions={
          <>
            <Button
              variant="quiet"
              label={CONTROL_WORDS.cancel}
              onPress={close}
            />
            <Button
              variant="main"
              label={COUNCIL_ASK_WORDS.ask}
              onPress={ask}
            />
          </>
        }
      />
      <EmailCodeSheet
        open={asking?.needsEmail === true}
        onClose={close}
        title={asking?.title ?? ""}
        line={asking?.line}
        field={{
          label: SCHOOL_STEP_COPY.emailLabel,
          placeholder: schoolEmailPlaceholder([]),
        }}
        form={form}
        track="council-ask"
      />
    </>
  );
}
