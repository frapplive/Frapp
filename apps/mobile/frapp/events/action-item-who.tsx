import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  WHO_FINDER_WORDS,
  type WhoChoice,
} from "@repo/hooks/event-who-choices";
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
  MINUTES_DRAFT_COPY,
  memberLabel,
  type ActionItemWho,
} from "@repo/validation";
import { WhoFinder } from "../calendar/who-finder";
import { Beside, type Box, openBeside } from "../ui/beside";
import { Button } from "../ui/button";
import { PickerPill, type PickerSize } from "../ui/picker";
import { space } from "../theme";

/** What a finder line picks: a set or a person. */
function lineOf(choice: WhoChoice): TaskPickedLine {
  const set = taskWhoSetOf(choice);
  return set ? { kind: "set", set } : { kind: "person", userId: choice.id };
}

/**
 * Who an action item or a suggested task is for, as a chip that opens the
 * people finder right under itself (cutover 3B7, #7289; #7976): one member,
 * several, or everyone the meeting invites, each ticked in place, so a pick
 * never wipes the others. The draft's Tasks tab, the one-page editor and
 * the suggested-task card all draw it; web's twin is
 * `apps/web/frapp/events/action-item-who.tsx`, with the same props. What a
 * tick does is `toggleActionItemWho` (`@repo/validation`), which web reads
 * too. The suggested-task card's chip also offers the chapter's tiers,
 * roles and classes (`offerSets`, 2026-12-17).
 */
export function ActionItemWhoChip<W extends TaskPickedWho = ActionItemWho>({
  who,
  onChange,
  label,
  placeholder = MINUTES_DRAFT_COPY.addSomeone,
  size = "chip",
  offerInvited = true,
  offerSets = false,
  dashed = false,
  warn = false,
  onDone,
  onDismiss,
}: {
  who: W;
  onChange: (who: W) => void;
  /** What the chip picks, for a screen reader and the finder's list. */
  label: string;
  /** What the dashed chip says while nobody is named. */
  placeholder?: string;
  size?: PickerSize;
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
  /** Frapp's guess, drawn dashed until a person picks. */
  dashed?: boolean;
  /** The warning edge: a name the minutes said that matched no one. */
  warn?: boolean;
  /**
   * Done, drawn under the list only when given: a minutes row's Assign
   * sends its picks then (#6062), as web's finder's Done does.
   */
  onDone?: () => void;
  /** Closed without Done (a tap outside, Back): the picks are dropped. */
  onDismiss?: () => void;
}) {
  const pill = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  const { nameFor } = useMemberDisplayNames();
  // The sets are read once the chip shows one, so its name is known.
  const people = useTaskWhoChoices({
    sets: offerSets,
    enabled: at !== null || who.kind === "set",
  });
  const shown = taskPickedWhoLabel(
    who,
    (userId) => memberLabel(nameFor(userId), userId),
    people.directory,
  );
  // Without `offerSets` no set line is drawn, so the answer stays the
  // action item's own kind (`W`).
  const toggle = (line: TaskPickedLine, on: boolean) =>
    onChange(toggleTaskPickedWho(who, line, on) as W);
  return (
    <>
      <View ref={pill} collapsable={false} style={styles.anchor}>
        <PickerPill
          shown={shown}
          placeholder={placeholder}
          label={label}
          size={size}
          dashed={dashed}
          warn={warn}
          held={at !== null}
          onPress={() => openBeside(pill.current, setAt)}
        />
      </View>
      <Beside
        wide
        at={at}
        label={label}
        onClose={() => {
          setAt(null);
          onDismiss?.();
        }}
      >
        <WhoFinder
          label={label}
          peopleOnly={!offerSets}
          words={
            offerSets
              ? {
                  search: TASK_WHO_FINDER_WORDS.search,
                  none: TASK_WHO_FINDER_WORDS.none,
                }
              : undefined
          }
          choices={people.choices}
          loading={people.loading}
          everyone={
            offerInvited
              ? {
                  label: MINUTES_DRAFT_COPY.everyoneInvited,
                  on: who.kind === "invited",
                  onToggle: (on) => toggle({ kind: "invited" }, on),
                }
              : undefined
          }
          picked={(choice) => taskPickedWhoHas(who, lineOf(choice))}
          onToggle={(choice, on) => toggle(lineOf(choice), on)}
        />
        {onDone ? (
          <View style={styles.done}>
            <Button
              variant="main"
              size="base"
              label={WHO_FINDER_WORDS.done}
              onPress={() => {
                setAt(null);
                onDone();
              }}
            />
          </View>
        ) : null}
      </Beside>
    </>
  );
}

const styles = StyleSheet.create({
  // The pill keeps its own width; the view only gives the bubble a place.
  anchor: { alignSelf: "flex-start" },
  done: { alignSelf: "flex-end", paddingTop: space[3] },
});
