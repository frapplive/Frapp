import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { loneMenuRow } from "@repo/hooks/event-menu";
import { useGuardedBySwipe } from "@/lib/swipe-claim";
import { CONTROL_WORDS, moreLabel } from "@repo/validation";
import { color, opacity, size, space, text } from "@repo/theme/phone";
import { IconButton } from "./button";
import { emojiText } from "./emoji";
import { useHeaderMarks } from "./header-marks";
import { type MenuEntry, MoreMenu } from "./menu";
import { Symbol } from "./symbol";
import { SMALL_SYMBOL_REACH } from "./touch";

type HeaderProps = {
  /**
   * The screen's title. A record's page (an event, a task) passes none: its
   * title is the first thing in its content.
   */
  title?: string;
  /**
   * What the page is, which names its menu in the title's place, on a page
   * that draws no title: "this event" reads "More for this event".
   */
  thing?: string;
  /**
   * The title is a door: a press opens what it names, and a chevron after
   * it says so (the chapter's name atop Chat opens the chapter's page,
   * R10Phones). `titleLabel` is what a screen reader hears in the title's
   * place.
   */
  onTitle?: () => void;
  titleLabel?: string;
  /**
   * One quiet line under a title that is a door, and what a press on it
   * opens. Under any other title it is only words.
   */
  titleLine?: string;
  onTitleLine?: () => void;
  titleLineLabel?: string;
  /**
   * The face of the person the page is about (a prospect, R14Phones), before
   * their name, which is then set in the text face with `titleLine` under it.
   */
  titleIcon?: ReactNode;
  /** The page's views: one `ViewSwitch`, on its own line under the title. */
  views?: ReactNode;
  /** The trailing controls, always in this order: filter, aside, then More. */
  filter?: ReactNode;
  /**
   * A symbol of its own beside them, about the whole page: Resources' Google
   * Drive status (3C11, #7303), the bell atop Chat. The app's own status mark
   * (the connection, a recording, an update) leads the buttons by itself
   * (`useHeaderMarks`).
   */
  aside?: ReactNode;
  /**
   * The page's menu: the same entries a long press on the thing opens. A menu
   * of one is that one's own button, never a ··· of one (`loneMenuRow`).
   */
  more?: readonly MenuEntry[];
  /**
   * The menu is the page's settings: its button is the gear, named
   * `moreLabel` (your Profile's, Paul 2026-12-14), not "...".
   */
  moreIsSettings?: { label: string };
};

/**
 * The top of a phone screen: what it is, and the few things that are about
 * the whole page. The way back, the page's main button and its search are in
 * the bar at the bottom, where a thumb is (`Screen`'s `bar`, #9140).
 */
export function Header({
  title,
  thing,
  onTitle,
  titleLabel,
  titleLine,
  onTitleLine,
  titleLineLabel,
  titleIcon,
  views,
  filter,
  aside,
  more,
  moreIsSettings,
}: HeaderProps) {
  // The app's one status mark, drawn with the buttons on the header in
  // front (`../shell/status-marks.tsx`).
  const marks = useHeaderMarks();
  // Inside a screen-wide swipe (the Chat tab's), a slide that starts on the
  // title is the swipe's, never a tap (`lib/swipe-claim.ts`).
  const titlePress = useGuardedBySwipe(onTitle) ?? undefined;
  const titleLinePress = useGuardedBySwipe(onTitleLine) ?? undefined;
  const name = thing ?? title;
  // A greyed row stays in its menu, which has the room to say why.
  const only = loneMenuRow(more);
  const lone = only?.disabled ? null : only;
  const trails = filter || aside || marks || (more && more.length > 0);
  // A page with no title and nothing to press has no row to leave empty.
  const row =
    title || trails ? (
      <View style={styles.row}>
        {title && onTitle ? (
          <View style={styles.fill}>
            {/* The whole title is the door to a finger. To a screen reader
                it is two things, so the screen keeps its heading: the title,
                still a heading, then the door as a button named for where
                it leads. */}
            <Pressable
              accessible={false}
              onPress={titlePress}
              style={({ pressed }) => [
                styles.door,
                pressed && styles.doorPressed,
              ]}
            >
              <Text
                accessibilityRole="header"
                accessibilityLabel={title}
                numberOfLines={1}
                style={[styles.doorTitle, styles.titleText]}
              >
                {emojiText(title, TITLE)}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={titleLabel ?? title}
                onPress={titlePress}
                hitSlop={SMALL_SYMBOL_REACH}
              >
                <Symbol name="expand" size="small" tint={color.textMuted} />
              </Pressable>
            </Pressable>
            {titleLine ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={titleLineLabel ?? titleLine}
                onPress={titleLinePress}
                hitSlop={SMALL_SYMBOL_REACH}
                style={({ pressed }) => [
                  styles.titleLine,
                  pressed && styles.doorPressed,
                ]}
              >
                <Text numberOfLines={1} style={styles.titleLineText}>
                  {titleLine}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : title && titleIcon ? (
          <View style={styles.person}>
            {titleIcon}
            <View style={styles.fill}>
              <Text
                accessibilityRole="header"
                accessibilityLabel={title}
                // The name gives way last: a long one takes a second line.
                numberOfLines={2}
                style={styles.personName}
              >
                {emojiText(title, "title")}
              </Text>
              {titleLine ? (
                <Text numberOfLines={1} style={styles.titleLineText}>
                  {titleLine}
                </Text>
              ) : null}
            </View>
          </View>
        ) : title ? (
          <View style={styles.fill}>
            <Text
              accessibilityRole="header"
              accessibilityLabel={title}
              // The name gives way last: a long one takes a second line.
              numberOfLines={2}
              style={styles.titleText}
            >
              {emojiText(title, TITLE)}
            </Text>
            {titleLine ? (
              <Text numberOfLines={1} style={styles.titleLineText}>
                {titleLine}
              </Text>
            ) : null}
          </View>
        ) : (
          <View style={styles.fill} />
        )}
        {trails ? (
          <View style={styles.actions}>
            {/* The status mark leads the header's buttons, so the ones a
                member reaches for never move when it comes or goes; only
                the title gives up its room. */}
            {marks}
            {filter}
            {aside}
            {lone ? (
              <IconButton
                track="Header: its one row"
                surface="glass"
                symbol={lone.icon}
                label={lone.label}
                onPress={lone.onSelect}
              />
            ) : more ? (
              <MoreMenu
                surface="glass"
                label={
                  moreIsSettings?.label ??
                  (name ? moreLabel(name) : CONTROL_WORDS.more)
                }
                symbol={moreIsSettings ? "settings" : "more"}
                entries={more}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    ) : null;
  return (
    <View>
      {row}
      {views ? <View style={styles.views}>{views}</View> : null}
    </View>
  );
}

/** The role every title is set in, and an emoji in it (a channel's name). */
const TITLE = "displayLarge";

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    minHeight: size.paneHeaderCompact,
    // The title starts at the screen's one edge, and the last button ends at
    // it (#6706).
    paddingHorizontal: size.screenInset,
  },
  titleText: { ...text(TITLE), color: color.text },
  fill: { flex: 1 },
  person: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
  },
  personName: { ...text("title"), color: color.text },
  // A title that opens something is as wide as its words, so the press
  // lands on the name and its chevron, not on the empty row beside them.
  door: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    gap: space[1.5],
    minHeight: size.touch,
  },
  doorPressed: { opacity: opacity.pressed },
  // Tucked under the title, so the header grows by one small line only.
  titleLine: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    marginTop: -space[1],
  },
  titleLineText: { ...text("meta"), color: color.textMuted },
  doorTitle: { flexShrink: 1, color: color.text },
  actions: { flexDirection: "row", alignItems: "center", gap: space[2] },
  views: { paddingHorizontal: size.screenInset, paddingTop: space[3] },
});
