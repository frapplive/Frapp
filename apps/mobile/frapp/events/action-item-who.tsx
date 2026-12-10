import { useState } from "react";
import { useMemberDisplayNames } from "@repo/hooks";
import { useWhoChoices } from "@repo/hooks/event-who-choices";
import {
  MINUTES_DRAFT_COPY,
  actionItemWhoHas,
  actionItemWhoLabel,
  actionItemWhoOf,
  memberLabel,
  toggleActionItemWho,
  withActionItemWho,
  type MeetingActionItem,
} from "@repo/validation";
import { WhoSheet } from "../calendar/who-sheet";
import { PickerPill, type PickerSize } from "../ui/picker";

/**
 * Who an action item is for, as a chip and the people finder it opens
 * (cutover 3B7, #7289; R7Phones 8): one member, several, or everyone the
 * meeting invites, each ticked in place. Shared by the draft's Tasks tab
 * (`minutes-tabs.tsx`) and the one-page editor (`minutes/minutes-editor.tsx`),
 * so a pick in either keeps an item's several people or everyone invited
 * instead of wiping them. What a tick does is `toggleActionItemWho`
 * (`@repo/validation`), which web's `action-item-who.tsx` reads too.
 */
export function ActionItemWhoChip({
  item,
  label,
  placeholder = MINUTES_DRAFT_COPY.addSomeone,
  size = "chip",
  onChange,
}: {
  item: MeetingActionItem;
  /** What the chip picks, for a screen reader and the sheet's title. */
  label: string;
  /** What the dashed chip says while nobody is named. */
  placeholder?: string;
  size?: PickerSize;
  onChange: (item: MeetingActionItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const { nameFor } = useMemberDisplayNames();
  const people = useWhoChoices({ roles: false, enabled: open });
  const who = actionItemWhoOf(item);
  const shown = actionItemWhoLabel(who, (userId) =>
    memberLabel(nameFor(userId), userId),
  );
  return (
    <>
      <PickerPill
        shown={shown}
        placeholder={placeholder}
        label={label}
        size={size}
        held={open}
        onPress={() => setOpen(true)}
      />
      <WhoSheet
        open={open}
        onClose={() => setOpen(false)}
        label={label}
        peopleOnly
        choices={people.choices}
        loading={people.loading}
        everyone={{
          label: MINUTES_DRAFT_COPY.everyoneInvited,
          on: who.kind === "invited",
          onToggle: (on) =>
            onChange(
              withActionItemWho(
                item,
                toggleActionItemWho(who, { kind: "invited" }, on),
              ),
            ),
        }}
        picked={(choice) =>
          actionItemWhoHas(who, { kind: "person", userId: choice.id })
        }
        onToggle={(choice, on) =>
          onChange(
            withActionItemWho(
              item,
              toggleActionItemWho(
                who,
                { kind: "person", userId: choice.id },
                on,
              ),
            ),
          )
        }
      />
    </>
  );
}
