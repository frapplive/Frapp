"use client";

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
  const viewerId = useViewerUserId();
  // The members are read only once the picker asks; the picker itself reads
  // the chat only while open.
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
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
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
        // The pick stays on this row, so the focus goes back to the chip.
        focusBackOnPick
        onClose={() => setOpen(false)}
        onPick={(destination) => onPick(tellRecipientOf(destination))}
      />
    </>
  );
}
