import { type ComponentProps, type ReactNode, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { moreLabel } from "@repo/validation";
import { opacity, size, space } from "@repo/theme/phone";
import { DayTicket } from "@repo/ui/phone/day-ticket";
import { emojiText } from "./emoji";
import { type MenuEntry, MoreMenu, useThingMenu } from "./menu";
import { pressTag } from "./press-name";
import { type CardTake, TakePress } from "./task-card";

/**
 * A meeting's ticket under a finger (`@repo/ui`'s `DayTicket`): a press opens
 * it, a hold is its menu, and its gold button is a press of its own beside
 * the ticket's.
 */
export function PressedMeeting({
  track,
  title,
  named,
  label,
  take,
  menu,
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
  onOpen: () => void;
} & Pick<
  ComponentProps<typeof DayTicket>,
  "day" | "line" | "points" | "color"
>) {
  const box = useRef<View>(null);
  const thing = useThingMenu(menu, { label: named, box });
  return (
    <View ref={box} collapsable={false}>
      <Pressable
        {...pressTag(track)}
        accessibilityRole="button"
        accessibilityLabel={label}
        {...thing.actions}
        onPress={onOpen}
        onLongPress={thing.onLongPress}
        style={({ pressed }) => (pressed || thing.isOpen) && styles.pressed}
      >
        <DayTicket
          {...drawn}
          title={emojiText(title, "title")}
          take={take?.word}
          held={take ? take.unmet !== null || take.pending : undefined}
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
  more: { position: "absolute", top: 0, right: space[0.5] },
  stack: { gap: space[2.5], paddingHorizontal: size.screenInset },
});
