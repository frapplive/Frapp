"use client";

import type { useCouncilAsk } from "@repo/hooks";
import {
  CONTROL_WORDS,
  COUNCIL_ASK_WORDS,
  SCHOOL_STEP_COPY,
  schoolEmailPlaceholder,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { EmailCodeDialog } from "../ui/email-code-dialog";

/**
 * Asking to join a council (#8916): what it will see, and Ask to join; the
 * first time, the officer's school email and its code on the way. The
 * phone's is `apps/mobile/frapp/council/council-ask-dialog.tsx`.
 */
export function CouncilAskDialog({
  join: { asking, close, ask, form },
}: {
  join: ReturnType<typeof useCouncilAsk>;
}) {
  const onOpenChange = (open: boolean) => (open ? undefined : close());
  return (
    <>
      <Dialog
        open={asking !== null && !asking.needsEmail}
        onOpenChange={onOpenChange}
        track="Ask to join a council"
        title={asking?.title ?? ""}
        line={asking?.line}
        actions={
          <>
            <Button label={CONTROL_WORDS.cancel} onClick={close} />
            <Button
              label={COUNCIL_ASK_WORDS.ask}
              variant="main"
              onClick={ask}
            />
          </>
        }
      />
      <EmailCodeDialog
        open={asking?.needsEmail === true}
        onOpenChange={onOpenChange}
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
