"use client";

import { memberLabel, useMemberDisplayNames } from "@repo/hooks";
import type { WhoChoice } from "@repo/hooks/event-who-choices";
import {
  TASK_WHO_FINDER_WORDS,
  taskPickedWhoHas,
  taskPickedWhoLabel,
  taskWhoSetOf,
  toggleTaskPickedWho,
  useTaskWhoChoices,
  type TaskPickedLine,
  type TaskPickedWho,
} from "@repo/hooks/task-who-finder";
import {
  ACTION_ITEM_INVITED_ID,
  MINUTES_DRAFT_COPY,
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

/** What a finder line picks: Everyone invited, a set, or a person. */
function lineOf(choice: WhoChoice): TaskPickedLine {
  if (choice.kind === "role" && choice.id === ACTION_ITEM_INVITED_ID) {
    return { kind: "invited" };
  }
  const set = taskWhoSetOf(choice);
  return set ? { kind: "set", set } : { kind: "person", userId: choice.id };
}

/**
 * Who an action item is for, as a chip that opens the people finder
 * (cutover 3B7, #7289; R7Draft): one member, several, or everyone the
 * meeting invites, each ticked in the finder, so an item for several people
 * or for everyone reads true and a pick never wipes them. The draft's Tasks
 * tab and the one-page editor (3B6) both draw it; the phone's twin is
 * `apps/mobile/frapp/events/action-item-who.tsx`. The suggested-task card
 * draws it too, for the people it names, and offers the chapter's tiers,
 * roles and classes beside them (`offerSets`, 2026-12-17), since a
 * suggested task can go to one where an action item can't.
 */
export function ActionItemWhoChip<W extends TaskPickedWho = ActionItemWho>({
  who,
  onChange,
  label,
  size = "chip",
  placeholder = MINUTES_DRAFT_COPY.addSomeone,
  offerInvited = true,
  offerSets = false,
  className,
  onDone,
  onDismiss,
}: {
  who: W;
  onChange: (who: W) => void;
  /** What the chip picks, for a screen reader: "Who Book the bus is for". */
  label: string;
  size?: PickerSize;
  placeholder?: string;
  /**
   * Offer Everyone invited as the finder's first line. The suggested-task
   * card offers it only where the minutes said so (3B7).
   */
  offerInvited?: boolean;
  /**
   * Offer the chapter, its tiers, roles and classes above the people: the
   * suggested-task card's chip, whose accept takes a set. A set replaces
   * the people, and a person the set.
   */
  offerSets?: boolean;
  /** The pill's own look: dashed for Frapp's guess, the warning edge. */
  className?: string;
  /** Done: a minutes row's Assign sends its picks then (#6062). */
  onDone?: () => void;
  /** Closed without Done: a minutes row's Assign drops its picks. */
  onDismiss?: () => void;
}) {
  const people = useTaskWhoChoices({ sets: offerSets });
  const { nameFor } = useMemberDisplayNames();
  const shown = taskPickedWhoLabel(
    who,
    (userId) => memberLabel(nameFor(userId), userId),
    people.directory,
  );
  return (
    <WhoFinder
      label={label}
      onDone={onDone}
      onDismiss={onDismiss}
      peopleOnly={!offerSets}
      words={
        offerSets
          ? {
              search: TASK_WHO_FINDER_WORDS.search,
              none: TASK_WHO_FINDER_WORDS.none,
            }
          : undefined
      }
      choices={offerInvited ? [INVITED, ...people.choices] : people.choices}
      loading={people.loading}
      picked={(choice) => taskPickedWhoHas(who, lineOf(choice))}
      onToggle={(choice, on) =>
        // Without `offerSets` no set line is drawn, so the answer stays the
        // action item's own kind (`W`).
        onChange(toggleTaskPickedWho(who, lineOf(choice), on) as W)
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
