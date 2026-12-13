import { useMemo, useState } from "react";
import { useViewerUserId } from "@repo/hooks";
import { useWhoChoices } from "@repo/hooks/event-who-choices";
import {
  tellPeopleOf,
  tellRecipientOf,
} from "@repo/hooks/forward-destinations";
import { useMinutesTellLabel } from "@repo/hooks/minutes-tell";
import {
  MINUTES_DRAFT_COPY,
  type MinutesDraftTellRow,
} from "@repo/validation";
import { ForwardPicker } from "../chat/forward-picker";
import { PickerPill } from "../ui/picker";

/**
 * Who a draft's To tell message goes to, as a chip (#7531;
 * `spec/behavior/meetings.md` § Messages sent at posting), web's
 * `apps/web/frapp/events/tell-recipient.tsx`: the member's name or
 * `#channel`, or "Pick who to tell" while the draft left it open. It opens
 * Forward's sheet (the one Send to a channel asks with), with the chapter's
 * members in place of the one-to-one conversations, so a member nobody has
 * messaged yet can be picked as well as a channel.
 */
export function TellRecipientChip({
  row,
  onPick,
}: {
  row: MinutesDraftTellRow;
  onPick: (to: { userId: string } | { channelId: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const shown = useMinutesTellLabel(row);
  // The viewer is read at once (the app has them already), so they are
  // never offered while the sheet opens; the members only once it asks.
  const viewerId = useViewerUserId();
  const who = useWhoChoices({ roles: false, enabled: open });
  const people = useMemo(
    () => tellPeopleOf(who.choices, viewerId),
    [who.choices, viewerId],
  );
  return (
    <>
      <PickerPill
        size="chip"
        label={MINUTES_DRAFT_COPY.tellTo(row.message)}
        shown={shown}
        placeholder={MINUTES_DRAFT_COPY.pickWhoToTell}
        held={open}
        onPress={() => setOpen(true)}
      />
      <ForwardPicker
        open={open}
        title={MINUTES_DRAFT_COPY.tellPickerTitle}
        viewerId={viewerId}
        people={people ?? []}
        peopleRead={{
          // The viewer not known yet waits too, so they are never offered.
          loading: who.loading || people === null,
          failed: who.failed,
          error: who.error,
          retrying: who.retrying,
          retry: who.retry,
        }}
        onClose={() => setOpen(false)}
        onPick={(destination) => onPick(tellRecipientOf(destination))}
      />
    </>
  );
}
