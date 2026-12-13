import { useMemo, useState } from "react";
import { useViewerUserId } from "@repo/hooks";
import { useWhoChoices } from "@repo/hooks/event-who-choices";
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
  // The members and the viewer are read only once the sheet asks.
  const viewerId = useViewerUserId({ enabled: open });
  const { choices } = useWhoChoices({ roles: false, enabled: open });
  const people = useMemo(
    () => choices.filter((choice) => choice.kind === "person"),
    [choices],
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
        people={people}
        onClose={() => setOpen(false)}
        onPick={(destination) =>
          onPick(
            destination.userId
              ? { userId: destination.userId }
              : { channelId: destination.id },
          )
        }
      />
    </>
  );
}
