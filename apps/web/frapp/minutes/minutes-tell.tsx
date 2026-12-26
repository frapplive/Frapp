"use client";

import { useMemo, useState } from "react";
import { useViewerUserId } from "@repo/hooks";
import { useWhoChoices } from "@repo/hooks/event-who-choices";
import {
  tellPeopleOf,
  tellRecipientOf,
} from "@repo/hooks/forward-destinations";
import { useMinutesTellLabel } from "@repo/hooks/minutes-tell";
import type { MinutesWriting } from "@repo/hooks/minutes-writing";
import { WrittenTask } from "@repo/ui/web/task-card";
import {
  MEETING_TELL_MESSAGE_MAX_LENGTH,
  MINUTES_DRAFT_COPY as C,
  type MinutesDraftTellRow,
} from "@repo/validation";
import { ForwardPicker } from "../chat/forward-picker";
import { MoreMenu } from "../ui/menu";
import { PaperField } from "../ui/paper-field";
import { PickerPill } from "../ui/picker";
import { S } from "../ui/symbol";

/**
 * A message the draft sends when it posts (#7531;
 * `spec/behavior/meetings.md` § Messages sent at posting): its words typed
 * where they stand, who gets it as a pill, and ⋯ to make it a task or remove
 * it. The phone's `WrittenTell` (`apps/mobile/frapp/minutes/minutes-tell.tsx`).
 */
export function WrittenTell({
  row,
  item,
}: {
  row: MinutesDraftTellRow;
  item: MinutesWriting["item"];
}) {
  // What is typed until the field is left. The draft keeps a message trimmed
  // and never blank, so it can't be what the field shows meanwhile.
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <WrittenTask
      lead={<S.message aria-hidden="true" className="fr:size-icon" />}
      title={(atClass) => (
        <PaperField
          at={atClass}
          on="task"
          value={typed ?? row.message}
          onChange={(message) => {
            setTyped(message);
            item.tellWords(row.index, message);
          }}
          onBlur={() => setTyped(null)}
          label={C.message}
          maxLength={MEETING_TELL_MESSAGE_MAX_LENGTH}
        />
      )}
      menu={
        <MoreMenu
          size="small"
          label={C.more(row.message)}
          entries={[
            {
              label: C.makeTask,
              icon: <S.task />,
              onSelect: () => item.makeTask(row.index),
            },
            {
              label: C.remove,
              icon: <S.delete />,
              danger: true,
              onSelect: () => item.remove(row.index),
            },
          ]}
        />
      }
    >
      <TellRecipientPill
        row={row}
        onPick={(to) => item.tellTo(row.index, to)}
      />
    </WrittenTask>
  );
}

/**
 * Who it goes to: the member's name or `#channel`, or "Pick who to tell"
 * while the draft left it open. It opens Forward's picker, with the chapter's
 * members in place of the one-to-one conversations, so a member nobody has
 * messaged yet can be picked as well as a channel.
 */
function TellRecipientPill({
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
        size="small"
        label={C.tellTo(row.message)}
        shown={shown}
        placeholder={C.pickWhoToTell}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      />
      <ForwardPicker
        open={open}
        title={C.tellPickerTitle}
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
        // The pick stays on this card, so the focus goes back to the pill.
        focusBackOnPick
        onClose={() => setOpen(false)}
        onPick={(destination) => onPick(tellRecipientOf(destination))}
      />
    </>
  );
}
