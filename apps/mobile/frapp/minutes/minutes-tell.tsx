import { useMemo, useState } from "react";
import { useViewerUserId } from "@repo/hooks";
import { useWhoChoices } from "@repo/hooks/event-who-choices";
import {
  tellPeopleOf,
  tellRecipientOf,
} from "@repo/hooks/forward-destinations";
import { useMinutesTellLabel } from "@repo/hooks/minutes-tell";
import type { MinutesWriting } from "@repo/hooks/minutes-writing";
import {
  MEETING_TELL_MESSAGE_MAX_LENGTH,
  MINUTES_DRAFT_COPY as C,
  type MinutesDraftTellRow,
} from "@repo/validation";
import { paper } from "@repo/theme/paper";
import { WrittenTask } from "@repo/ui/phone/task-card";
import { ForwardPicker } from "../chat/forward-picker";
import { MoreMenu } from "../ui/menu";
import { PaperField } from "../ui/paper-field";
import { PickerPill } from "../ui/picker";
import { Symbol } from "../ui/symbol";

/**
 * A message the draft sends when it posts (#7531;
 * `spec/behavior/meetings.md` § Messages sent at posting): its words typed
 * where they stand, who gets it as a pill, and ⋯ to make it a task or remove
 * it. Web's `WrittenTell` (`apps/web/frapp/minutes/minutes-tell.tsx`).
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
      lead={<Symbol name="message" size="large" tint={paper.ink} />}
      title={(at) => (
        <PaperField
          at={at}
          on="task"
          role="title"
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
          track="minutes: message more"
          label={C.more(row.message)}
          entries={[
            {
              label: C.makeTask,
              icon: "task",
              onSelect: () => item.makeTask(row.index),
            },
            {
              label: C.remove,
              icon: "delete",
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
 * while the draft left it open. It opens Forward's sheet, with the chapter's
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
        size="small"
        label={C.tellTo(row.message)}
        shown={shown}
        placeholder={C.pickWhoToTell}
        held={open}
        onPress={() => setOpen(true)}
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
        onClose={() => setOpen(false)}
        onPick={(destination) => onPick(tellRecipientOf(destination))}
      />
    </>
  );
}
