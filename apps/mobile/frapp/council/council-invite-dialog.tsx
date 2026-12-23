import type { useCouncilInvite } from "@repo/hooks";
import { COUNCIL_INVITE_WORDS as WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

/**
 * A council's invite, opened from Needs you (#8875, the same question as
 * web's): what the council would see, then Not now, Decline or Join. Back and a tap
 * outside leave the invite waiting.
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
      onClose={close}
      track={WORDS.row}
      title={asking?.title ?? ""}
      line={asking?.line}
      actions={
        <>
          <Button
            variant="quiet"
            label={WORDS.later}
            track="Answer council invite later"
            onPress={close}
          />
          <Button
            variant="quiet"
            label={WORDS.decline}
            track="Decline council invite"
            onPress={() => answer("declined")}
          />
          <Button
            variant="main"
            label={WORDS.join}
            track="Join council"
            onPress={() => answer("accepted")}
          />
        </>
      }
    />
  );
}
