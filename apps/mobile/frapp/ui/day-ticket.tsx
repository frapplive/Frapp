import { type ComponentProps, type ReactNode, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { moreLabel } from "@repo/validation";
import {
  eventTypeColor,
  opacity,
  radius,
  size,
  space,
} from "@repo/theme/phone";
import { DayTicket } from "@repo/ui/phone/day-ticket";
import { emojiText } from "@repo/ui/phone/emoji";
import { type MenuEntry, MoreMenu, useThingMenu } from "@repo/ui/phone/menu";
import { pressTag } from "@repo/ui/phone/press-name";
import { type CardTake, TakePress } from "./task-card";

/**
 * A meeting's ticket under a finger (`@repo/ui`'s `DayTicket`): a press opens
 * it, a hold is its menu, and its button is a press of its own beside the
 * ticket's. One of a few to pick from (`picked`) is a radio, ringed while it
 * is the one.
 */
export function PressedMeeting({
  track,
  title,
  named,
  label,
  take,
  menu,
  picked,
  onOpen,
  ...drawn
}: {
  track: string;
  title: string;
  /** What its ⋯ is said to be for: a name alone is every week's meeting. */
  named: string;
  /** All it says, in one line. */
  label: string;
  take?: CardTake | null;
  /** Its hold's rows, and its ⋯. */
  menu?: readonly MenuEntry[];
  picked?: boolean;
  /** Left out where there is nothing to open: it is only read. */
  onOpen?: () => void;
} & Pick<
  ComponentProps<typeof DayTicket>,
  "day" | "line" | "points" | "color" | "quiet"
>) {
  const box = useRef<View>(null);
  const thing = useThingMenu(menu, { label: named, box });
  return (
    <View ref={box} collapsable={false}>
      <Pressable
        {...pressTag(track)}
        accessibilityRole={
          picked !== undefined ? "radio" : onOpen ? "button" : undefined
        }
        accessibilityState={
          picked !== undefined ? { checked: picked } : undefined
        }
        accessibilityLabel={label}
        {...thing.actions}
        disabled={!onOpen}
        onPress={onOpen}
        onLongPress={thing.onLongPress}
        style={({ pressed }) => [
          picked && styles.picked,
          (pressed || thing.isOpen) && styles.pressed,
        ]}
      >
        <DayTicket
          {...drawn}
          title={emojiText(title, "title")}
          take={take?.word}
          held={take ? take.unmet !== null || take.pending : undefined}
          picked={picked}
          corner={thing.has ? "menu" : undefined}
        />
      </Pressable>
      {take ? <TakePress take={take} onHold={thing.onLongPress} /> : null}
      {menu && thing.has ? (
        <View style={styles.more} pointerEvents="box-none">
          <MoreMenu
            track={`${track}: more`}
            label={moreLabel(named)}
            entries={menu}
          />
        </View>
      ) : null}
      {thing.node}
    </View>
  );
}

/** Tickets, one under another. */
export function MeetingStack({ children }: { children: ReactNode }) {
  return <View style={styles.stack}>{children}</View>;
}

const styles = StyleSheet.create({
  pressed: { opacity: opacity.pressed },
  picked: {
    borderRadius: radius.group,
    outlineStyle: "solid",
    outlineWidth: 2,
    outlineOffset: 2,
    outlineColor: eventTypeColor.amber,
  },
  more: { position: "absolute", top: 0, right: space[0.5] },
  stack: { gap: space[2.5], paddingHorizontal: size.screenInset },
});
