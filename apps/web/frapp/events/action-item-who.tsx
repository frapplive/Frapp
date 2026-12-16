"use client";

import { memberLabel, useMemberDisplayNames } from "@repo/hooks";
import { useWhoChoices, type WhoChoice } from "@repo/hooks/event-who-choices";
import {
  ACTION_ITEM_INVITED_ID,
  MINUTES_DRAFT_COPY,
  actionItemWhoHas,
  actionItemWhoLabel,
  toggleActionItemWho,
  type ActionItemWho,
} from "@repo/validation";
import { WhoFinder } from "../calendar/who-finder";
import { PickerPill, type PickerSize } from "../ui/picker";

/** The finder's first line: everyone the meeting invites (#6449). */
const INVITED: WhoChoice = {
  kind: "role",
  id: ACTION_ITEM_INVITED_ID,
  name: MINUTES_DRAFT_COPY.everyoneInvited,
};

/**
 * Who an action item is for, as a chip that opens the people finder
 * (cutover 3B7, #7289; R7Draft): one member, several, or everyone the
 * meeting invites, each ticked in the finder, so an item for several people
 * or for everyone reads true and a pick never wipes them. The draft's Tasks
 * tab and the one-page editor (3B6) both draw it; the phone's twin is
 * `apps/mobile/frapp/events/action-item-who.tsx`. The suggested-task card
 * draws it too, for the people it names.
 */
export function ActionItemWhoChip({
  who,
  onChange,
  label,
  size = "chip",
  placeholder = MINUTES_DRAFT_COPY.addSomeone,
  offerInvited = true,
  className,
  onDone,
  onDismiss,
}: {
  who: ActionItemWho;
  onChange: (who: ActionItemWho) => void;
  /** What the chip picks, for a screen reader: "Who Book the bus is for". */
  label: string;
  size?: PickerSize;
  placeholder?: string;
  /**
   * Offer Everyone invited as the finder's first line. The suggested-task
   * card offers it only where the minutes said so (3B7).
   */
  offerInvited?: boolean;
  /** The pill's own look: dashed for Frapp's guess, the warning edge. */
  className?: string;
  /** Done: a minutes row's Assign sends its picks then (#6062). */
  onDone?: () => void;
  /** Closed without Done: a minutes row's Assign drops its picks. */
  onDismiss?: () => void;
}) {
  const people = useWhoChoices({ roles: false });
  const { nameFor } = useMemberDisplayNames();
  const shown = actionItemWhoLabel(who, (userId) =>
    memberLabel(nameFor(userId), userId),
  );
  const choiceOf = (choice: WhoChoice) =>
    choice.id === ACTION_ITEM_INVITED_ID && choice.kind === "role"
      ? ({ kind: "invited" } as const)
      : ({ kind: "person", userId: choice.id } as const);
  return (
    <WhoFinder
      label={label}
      onDone={onDone}
      onDismiss={onDismiss}
      peopleOnly
      choices={offerInvited ? [INVITED, ...people.choices] : people.choices}
      loading={people.loading}
      picked={(choice) => actionItemWhoHas(who, choiceOf(choice))}
      onToggle={(choice, on) =>
        onChange(toggleActionItemWho(who, choiceOf(choice), on))
      }
      trigger={
        <PickerPill
          size={size}
          label={label}
          shown={shown}
          placeholder={placeholder}
          aria-haspopup="dialog"
          className={className}
        />
      }
    />
  );
}
