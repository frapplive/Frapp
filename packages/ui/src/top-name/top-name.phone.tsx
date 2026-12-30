import { type ReactNode, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CONTROL_WORDS, moreLabel } from "@repo/validation";
import { color, opacity, size, space, text } from "@repo/theme/phone";
import { emojiText } from "../emoji/emoji.phone";
import { useHeaderMarks } from "../header-marks/header-marks.phone";
import { HeaderMenu, loneEntry } from "../header-menu/header-menu.phone";
import { Menu, type MenuEntry, useMenu } from "../menu/menu.phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { SMALL_SYMBOL_REACH } from "../touch/touch.phone";
import { useBackRoom } from "../way-back/way-back.phone";

type TopLine = {
  words: string;
  /** What a press on it opens, and what a screen reader calls that. */
  onPress?: () => void;
  label?: string;
  /** Its recorded name (`press-name`). */
  track?: string;
};

/**
 * The top of a page whose content runs up under the clock (a conversation, a
 * thread with Frapp Intelligence, a photo): its name, small and in the
 * middle, on no glass. A press on it opens the page's menu, and the chevron
 * says so, as Messages and WhatsApp open a conversation from its name. The
 * way back is before it, where the page keeps one (`WayBackPlace`). A menu of
 * one row is that row's own button beside the name (`HeaderMenu`).
 *
 * The page draws the blur under it (`EdgeBlur`). The row either side of the
 * name takes no touch.
 */
export function TopName({
  name,
  of = name,
  lead,
  mark,
  line,
  entries,
}: {
  name: string;
  /** What its menu is for, where the name would misname it (a photo's). */
  of?: string;
  /** Before the name: a person's face, a channel's #. */
  lead?: ReactNode;
  /** In the name's place: a name that is its own mark. */
  mark?: ReactNode;
  /** One quiet line under it: a channel's next meeting, a photo's day. */
  line?: TopLine | null;
  entries: readonly MenuEntry[];
}) {
  const marks = useHeaderMarks();
  const menu = useMenu();
  const door = useRef<View>(null);
  const lone = loneEntry(entries);
  const opens = entries.length > 0 && !lone;
  const more = of ? moreLabel(of) : CONTROL_WORDS.more;
  const open: typeof menu.openAt = (event) => menu.openAt(event, door.current);
  return (
    <View pointerEvents="box-none" style={[styles.row, styles.named]}>
      <View pointerEvents="none" style={styles.side} />
      <View style={styles.middle}>
        {/* The whole name is the door to a finger. To a screen reader it is
            the page's heading, then its menu's button. */}
        <Pressable
          ref={door}
          {...pressTag("Page name: menu")}
          accessible={false}
          disabled={!opens}
          hitSlop={NAME_REACH}
          onPress={open}
          style={({ pressed }) => [
            styles.door,
            (pressed || menu.at !== null) && styles.pressed,
          ]}
        >
          {lead}
          <Text
            accessibilityRole="header"
            accessibilityLabel={name}
            numberOfLines={1}
            adjustsFontSizeToFit={mark !== undefined}
            style={styles.name}
          >
            {mark ?? emojiText(name, "body")}
          </Text>
          {opens ? (
            <Pressable
              {...pressTag("Page name: menu")}
              accessibilityRole="button"
              accessibilityLabel={more}
              accessibilityState={{ expanded: menu.at !== null }}
              onPress={open}
              hitSlop={SMALL_SYMBOL_REACH}
            >
              <Symbol name="expand" size="small" tint={color.textMuted} />
            </Pressable>
          ) : null}
        </Pressable>
        {line ? <Line line={line} /> : null}
      </View>
      <View pointerEvents="box-none" style={[styles.side, styles.end]}>
        {marks}
        {lone ? (
          <HeaderMenu surface="glass" label={more} entries={entries} />
        ) : null}
      </View>
      <Menu at={menu.at} entries={entries} onClose={menu.close} centered />
    </View>
  );
}

function Line({ line }: { line: TopLine }) {
  const words = (
    <Text numberOfLines={1} style={styles.line}>
      {line.words}
    </Text>
  );
  if (!line.onPress) return words;
  return (
    <Pressable
      {...pressTag(line.track)}
      accessibilityRole="button"
      accessibilityLabel={line.label ?? line.words}
      onPress={line.onPress}
      hitSlop={LINE_REACH}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {words}
    </Pressable>
  );
}

/**
 * The top of a page that is part of another (a thread of its channel): one
 * quiet line at the start that says so, and the page's ··· at the end.
 */
export function TopPlace({
  title,
  place,
  entries,
}: {
  /**
   * What the page is, for a screen reader: a thread's first words. A page
   * that draws its own title (a suggestion) has none.
   */
  title?: string;
  /** "Thread in #general". */
  place: string;
  entries: readonly MenuEntry[];
}) {
  const marks = useHeaderMarks();
  const backRoom = useBackRoom();
  return (
    <View
      pointerEvents="box-none"
      style={[styles.row, { paddingLeft: size.screenInset + backRoom }]}
    >
      <Text
        accessibilityRole={title ? "header" : undefined}
        accessibilityLabel={title ? `${title}. ${place}` : place}
        numberOfLines={1}
        style={[styles.line, styles.place]}
      >
        {place}
      </Text>
      {marks}
      {entries.length > 0 ? (
        <HeaderMenu
          surface="glass"
          label={moreLabel(title ?? place)}
          entries={entries}
        />
      ) : null}
    </View>
  );
}

/** The name answers a touch across 44, up from the line under it. */
const NAME_REACH = { top: size.touch - size.controlSmall };
/** The line does too, all of it down: the name over it is a door of its own. */
const LINE_REACH = {
  ...SMALL_SYMBOL_REACH,
  top: 0,
  bottom: size.touch - (text("meta").lineHeight ?? 0),
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.touch,
    paddingHorizontal: size.screenInset,
  },
  // The name is level with Back, with or without a line under it.
  named: { alignItems: "flex-start" },
  // Each side keeps a button's room, so the name stays in the middle whether
  // or not the status mark is up.
  side: { minWidth: size.touch },
  end: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: space[2],
    height: size.touch,
  },
  middle: {
    flex: 1,
    alignItems: "center",
    paddingTop: space[1],
  },
  door: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    maxWidth: "100%",
    minHeight: size.controlSmall,
  },
  pressed: { opacity: opacity.pressed },
  name: { flexShrink: 1, ...text("body", "semibold"), color: color.text },
  line: { ...text("meta"), color: color.textMuted },
  place: { flex: 1 },
});
