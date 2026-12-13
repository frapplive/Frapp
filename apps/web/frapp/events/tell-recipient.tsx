"use client";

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
 * `spec/behavior/meetings.md` § Messages sent at posting): the member's
 * name or `#channel`, or "Pick who to tell" while the draft left it open.
 * It opens Forward's picker (the one Send to a channel asks with), with the
 * chapter's members in place of the one-to-one conversations, so a member
 * nobody has messaged yet can be picked as well as a channel. The phone's
 * twin is `apps/mobile/frapp/events/tell-recipient.tsx`.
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
  const label = MINUTES_DRAFT_COPY.tellTo(row.message);
  return (
    <>
      <PickerPill
        size="chip"
        label={label}
        shown={shown}
        placeholder={MINUTES_DRAFT_COPY.pickWhoToTell}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      />
      {/* Mounted only while it asks, so the draft reads nobody's chat until then. */}
      {open ? (
        <TellPicker onPick={onPick} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

function TellPicker({
  onPick,
  onClose,
}: {
  onPick: (to: { userId: string } | { channelId: string }) => void;
  onClose: () => void;
}) {
  const viewerId = useViewerUserId();
  const { choices } = useWhoChoices({ roles: false });
  const people = useMemo(
    () => choices.filter((choice) => choice.kind === "person"),
    [choices],
  );
  return (
    <ForwardPicker
      open
      title={MINUTES_DRAFT_COPY.tellPickerTitle}
      viewerId={viewerId}
      people={people}
      onClose={onClose}
      onPick={(destination) =>
        onPick(
          destination.userId
            ? { userId: destination.userId }
            : { channelId: destination.id },
        )
      }
    />
  );
}
