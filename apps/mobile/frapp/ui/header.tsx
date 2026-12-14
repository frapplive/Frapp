import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useGuardedBySwipe } from "@/lib/swipe-claim";
import {
  backLabel,
  closeLabel,
  CONTROL_WORDS,
  moreLabel,
} from "@repo/validation";
import { color, opacity, radius, size, space, text } from "../theme";
import { Button, IconButton } from "./button";
import { emojiText } from "./emoji";
import { Glass } from "./glass";
import { type MenuEntry, MoreMenu } from "./menu";
import { Symbol } from "./symbol";
import { SMALL_SYMBOL_REACH } from "./touch";

type HeaderProps = {
  /**
   * The screen's title. A record's page (an event, a task) passes none: its
   * title is the first thing in its content, under the header's buttons.
   */
  title?: string;
  /**
   * What the page is, when it draws no title, so its buttons still have a
   * name: "this event" reads "More for this event".
   */
  thing?: string;
  /**
   * What sits before the title. `none` on a tab's own screen, which has
   * nothing under it; `back` on a pushed screen; `close` on a form;
   * `cancel`, the worded Cancel, on a form whose commit is the header's
   * `action` (R15Calendar's New event and New task: "Cancel and the main
   * button on top").
   */
  lead?: "none" | "back" | "close" | "cancel";
  /** Where back goes, when the screen knows: "Calendar" reads "Back to Calendar". */
  backTo?: string;
  /** What the lead does. Back by default, so the arrow and the swipe agree. */
  onLead?: () => void;
  /**
   * The title is a door: a press opens what it names, and a chevron after
   * it says so (the chapter's name atop Chat opens the chapter's page,
   * R10Phones). `titleLabel` is what a screen reader hears in the title's
   * place.
   */
  onTitle?: () => void;
  titleLabel?: string;
  /**
   * The chevron after a title that is a door: `expand` (down, the default)
   * as the board draws it after the chapter's name atop Chat (R10Phones);
   * `open` (right) after a conversation's title, which pushes its details
   * and members (#6993, #7038, as Discord marks "# intros >").
   */
  titleCue?: "expand" | "open";
  /**
   * One quiet line under a title that is a door, and what a press on it
   * opens: a channel's next meeting, "Meets tomorrow at 6:30 PM" (#7689).
   * It adds no row of its own to the screen.
   */
  titleLine?: string;
  onTitleLine?: () => void;
  titleLineLabel?: string;
  /**
   * In the title's place, on a screen that is a search: its `SearchField`,
   * beside the way back (R10Phones, "Search"). `thing` still names the
   * screen for its buttons.
   */
  field?: ReactNode;
  /** The page's views: one `ViewSwitch`, on its own line under the title. */
  views?: ReactNode;
  /**
   * The trailing controls, always in this order, the same as web's page
   * header: search, filter, the one action, then More.
   */
  search?: ReactNode;
  filter?: ReactNode;
  /**
   * A status symbol that opens its own words, before the action:
   * Resources' Google Drive symbol (3C11, #7303), as web's header carries it
   * among its pane symbols.
   */
  status?: ReactNode;
  /** The one worded action: a base (36) main button ("Save", "Done"). */
  action?: ReactNode;
  /** The page's menu: the same entries a long press on the thing opens. */
  more?: readonly MenuEntry[];
  /**
   * The menu is the page's settings: its button is the gear, named
   * `moreLabel` (your Profile's, Paul 2026-12-14), not "...".
   */
  moreIsSettings?: { label: string };
  /**
   * One glass capsule holding the whole header, floating over a
   * conversation that scrolls under it (R6Phones' `.vtop`, #7834): the way
   * back, the title centred, the actions, each button inside the glass
   * rather than glass of its own. Its buttons passed in (`search`) are
   * `surface="inGlass"` at `size="base"`.
   */
  capsule?: boolean;
};

/**
 * A phone screen's header: the way back, the title, the actions. Every
 * pushed screen draws one, so there is always a visible way back beside the
 * swipe (rulebook § 8).
 *
 * The title is the light display face, large on a tab's own screen and a
 * step down beside a back arrow or a close, as the boards draw them
 * (R10Phones, R9bPhones). Its slots are web's page header's, in web's
 * order, so a page reads the same on both apps (P6).
 */
export function Header({
  title,
  thing,
  lead = "none",
  backTo,
  onLead,
  onTitle,
  titleLabel,
  titleCue = "expand",
  titleLine,
  onTitleLine,
  titleLineLabel,
  field,
  views,
  search,
  filter,
  status,
  action,
  more,
  moreIsSettings,
  capsule = false,
}: HeaderProps) {
  const router = useRouter();
  // Inside a screen-wide swipe (the Chat tab's), a slide that starts on the
  // title is the swipe's, never a tap (`lib/swipe-claim.ts`).
  const titlePress = useGuardedBySwipe(onTitle) ?? undefined;
  const titleLinePress = useGuardedBySwipe(onTitleLine) ?? undefined;
  const name = title ?? thing;
  const leadLabel =
    lead === "close"
      ? name
        ? closeLabel(name)
        : CONTROL_WORDS.close
      : backTo
        ? backLabel(backTo)
        : CONTROL_WORDS.back;
  // The role the title is set in: large on a tab's own screen, a step down
  // beside a back arrow, another on a form. An emoji in it is sized by the
  // same role (a channel's name).
  //
  // In a capsule the title is the board's: one body line, semibold, centred
  // between the buttons (`.vtop .nm`).
  const titleRole = capsule
    ? "body"
    : lead === "back"
      ? "display"
      : lead === "close" || lead === "cancel"
        ? "displaySmall"
        : "displayLarge";
  const titleStyle = capsule ? text("body", "semibold") : text(titleRole);
  // Inside the capsule a button is the glass's, never glass on glass.
  const buttonSurface = capsule ? "inGlass" : "glass";
  const buttonSize = capsule ? "base" : "large";
  const trails =
    search || filter || status || (more && more.length > 0) || action;
  const row = (
    <View style={capsule ? styles.capsuleRow : styles.row}>
      {lead === "none" ? null : lead === "cancel" ? (
        <Button
          size="base"
          label={CONTROL_WORDS.cancel}
          onPress={onLead ?? (() => router.back())}
        />
      ) : (
        <IconButton
          surface={buttonSurface}
          size={buttonSize}
          symbol={lead}
          label={leadLabel}
          onPress={onLead ?? (() => router.back())}
        />
      )}
      {field ? (
        <View style={styles.fill}>{field}</View>
      ) : title && onTitle ? (
        <View style={[styles.fill, capsule && styles.centred]}>
          {/* The whole title is the door to a finger. To a screen reader
                it is two things, so the screen keeps its heading: the title,
                still a heading, then the door as a button named for where
                it leads. */}
          <Pressable
            accessible={false}
            onPress={titlePress}
            style={({ pressed }) => [
              styles.door,
              capsule && styles.doorInCapsule,
              capsule && titleLine ? styles.doorWithLine : null,
              pressed && styles.doorPressed,
            ]}
          >
            <Text
              accessibilityRole="header"
              accessibilityLabel={title}
              numberOfLines={1}
              style={[styles.doorTitle, titleStyle]}
            >
              {emojiText(title, titleRole)}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={titleLabel ?? title}
              onPress={titlePress}
              hitSlop={SMALL_SYMBOL_REACH}
            >
              <Symbol name={titleCue} size="small" tint={color.textMuted} />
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
                capsule && styles.titleLineInCapsule,
                pressed && styles.doorPressed,
              ]}
            >
              <Text numberOfLines={1} style={styles.titleLineText}>
                {titleLine}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : title ? (
        <Text
          accessibilityRole="header"
          accessibilityLabel={title}
          numberOfLines={1}
          style={[styles.title, titleStyle, capsule && styles.titleCentred]}
        >
          {emojiText(title, titleRole)}
        </Text>
      ) : (
        <View style={styles.fill} />
      )}
      {trails ? (
        <View style={styles.actions}>
          {search}
          {filter}
          {status}
          {action}
          {more ? (
            <MoreMenu
              surface={buttonSurface}
              size={buttonSize}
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
  );
  return (
    // Beside a capsule the header is see-through, and so is it to a touch:
    // the messages under it take their own presses.
    <View pointerEvents={capsule ? "box-none" : "auto"}>
      {capsule ? <Glass style={styles.capsule}>{row}</Glass> : row}
      {views ? <View style={styles.views}>{views}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    minHeight: size.paneHeaderCompact,
    // The title, or the back button before it, starts at the screen's one
    // edge, and the last button ends at it (#6706).
    paddingHorizontal: size.screenInset,
  },
  // The capsule (`.vtop`): inside the screen's edge, a touch tall, its
  // buttons a step in from its round ends.
  capsule: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.full,
  },
  capsuleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    minHeight: size.touch,
    paddingHorizontal: space[1],
  },
  fill: { flex: 1 },
  centred: { alignItems: "center" },
  title: { flex: 1, color: color.text },
  titleCentred: { textAlign: "center" },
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
  // In the capsule the door spans the space between the buttons, its words
  // centred, so a press lands anywhere there; it gives up the touch height
  // only to a line under it, which is its own press.
  doorInCapsule: {
    alignSelf: "stretch",
    justifyContent: "center",
    gap: space[1],
  },
  doorWithLine: { minHeight: 0 },
  doorPressed: { opacity: opacity.pressed },
  // Tucked under the title, so the header grows by one small line only.
  titleLine: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    marginTop: -space[1],
  },
  titleLineInCapsule: { alignSelf: "center", marginTop: 0 },
  titleLineText: { ...text("meta"), color: color.textMuted },
  doorTitle: { flexShrink: 1, color: color.text },
  actions: { flexDirection: "row", alignItems: "center", gap: space[2] },
  views: { paddingHorizontal: size.screenInset, paddingTop: space[3] },
});
