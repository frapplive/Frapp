"use client";

import type { useCouncilInvite } from "@repo/hooks";
import { COUNCIL_INVITE_WORDS as WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

/**
 * A council's invite, opened from Needs you (#8875, the same question as the
 * phone's): what the council would see, then Not now, Decline or Join. Escape and a
 * click outside leave the invite waiting.
 */
export function CouncilInviteDialog({
  invite,
}: {
  invite: ReturnType<typeof useCouncilInvite>;
}) {
  const { asking, close, answer } = invite;
  return (
    <Dialog
      open={asking !== null}
      onOpenChange={(next) => (next ? undefined : close())}
      track={WORDS.row}
      title={asking?.title ?? ""}
      line={asking?.line}
      actions={
        <>
          <Button
            variant="quiet"
            track="Answer council invite later"
            onClick={close}
          >
            {WORDS.later}
          </Button>
          <Button
            variant="quiet"
            track="Decline council invite"
            onClick={() => answer("declined")}
          >
            {WORDS.decline}
          </Button>
          <Button
            variant="main"
            track="Join council"
            onClick={() => answer("accepted")}
          >
            {WORDS.join}
          </Button>
        </>
      }
    />
  );
}
