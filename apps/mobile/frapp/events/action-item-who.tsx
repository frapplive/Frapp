import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  useWhoChoices,
  WHO_FINDER_WORDS,
} from "@repo/hooks/event-who-choices";
import {
  MINUTES_DRAFT_COPY,
  actionItemWhoHas,
  actionItemWhoLabel,
  memberLabel,
  toggleActionItemWho,
  type ActionItemWho,
} from "@repo/validation";
import { WhoFinder } from "../calendar/who-finder";
import { Beside, type Box, openBeside } from "../ui/beside";
import { Button } from "../ui/button";
import { PickerPill, type PickerSize } from "../ui/picker";
import { space } from "../theme";

/**
 * Who an action item or a suggested task is for, as a chip that opens the
 * people finder right under itself (cutover 3B7, #7289; #7976): one member,
 * several, or everyone the meeting invites, each ticked in place, so a pick
 * never wipes the others. The draft's Tasks tab, the one-page editor and
 * the suggested-task card all draw it; web's twin is
 * `apps/web/frapp/events/action-item-who.tsx`, with the same props. What a
 * tick does is `toggleActionItemWho` (`@repo/validation`), which web reads
 * too.
 */
export function ActionItemWhoChip({
  who,
  onChange,
  label,
  placeholder = MINUTES_DRAFT_COPY.addSomeone,
  size = "chip",
  offerInvited = true,
  dashed = false,
  warn = false,
  onDone,
  onDismiss,
}: {
  who: ActionItemWho;
  onChange: (who: ActionItemWho) => void;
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
  const people = useWhoChoices({ roles: false, enabled: at !== null });
  const shown = actionItemWhoLabel(who, (userId) =>
    memberLabel(nameFor(userId), userId),
  );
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
          peopleOnly
          choices={people.choices}
          loading={people.loading}
          everyone={
            offerInvited
              ? {
                  label: MINUTES_DRAFT_COPY.everyoneInvited,
                  on: who.kind === "invited",
                  onToggle: (on) =>
                    onChange(toggleActionItemWho(who, { kind: "invited" }, on)),
                }
              : undefined
          }
          picked={(choice) =>
            actionItemWhoHas(who, { kind: "person", userId: choice.id })
          }
          onToggle={(choice, on) =>
            onChange(
              toggleActionItemWho(
                who,
                { kind: "person", userId: choice.id },
                on,
              ),
            )
          }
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
