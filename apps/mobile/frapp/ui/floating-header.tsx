import { type ReactNode, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import {
  backLabel,
  closeLabel,
  CONTROL_WORDS,
  moreLabel,
} from "@repo/validation";
import {
  color,
  opacity,
  radius,
  scrollbar,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { Beside, type Box, openBeside } from "./beside";
import { IconButton } from "./button";
import { emojiText } from "./emoji";
import { Glass } from "./glass";
import { useHeaderMarks } from "./header-marks";
import { type MenuEntry, MoreMenu } from "./menu";
import { Symbol, type SymbolName } from "./symbol";
import { SMALL_SYMBOL_REACH } from "./touch";

/** One of the two buttons in a floating header's pair (`pair`). */
type HeaderTool = {
  symbol: SymbolName;
  label: string;
  /** The name its presses are recorded under (`IconButton`'s). */
  track: string;
  onPress: () => void;
};

type FloatingHeaderProps = {
  title?: string;
  /**
   * What names its buttons, when the title would misname them (a photo
   * viewer's is whose photo it is, #8280).
   */
  thing?: string;
  /** `back` on a pushed screen, `close` on something opened over one. */
  lead?: "back" | "close";
  /** Where back goes, when the screen knows: "Calendar" reads "Back to Calendar". */
  backTo?: string;
  /** What the lead does. Back by default, so the arrow and the swipe agree. */
  onLead?: () => void;
  /**
   * Drawn in the title's words' place: a name that is its own mark. `title`
   * still says it to a screen reader.
   */
  titleMark?: ReactNode;
  /** Before the title: a channel's mark (`TitleMark`) or a person's face. */
  titleIcon?: ReactNode;
  /**
   * The title is a door: a press opens what it names, and a chevron after it
   * says so. `titleLabel` is what a screen reader hears in the title's place.
   */
  onTitle?: () => void;
  titleLabel?: string;
  /**
   * The chevron after a title that is a door: `expand` (down, the default),
   * or `open` (right) after a conversation's title, which pushes its details
   * and members (#6993, #7038, as Discord marks "# intros >").
   */
  titleCue?: "expand" | "open";
  /**
   * In `onTitle`'s place: what a press on the title opens under it, for a
   * thing whose few facts need no screen of their own (an open file's, Paul
   * 2026-12-21). `titleLabel` names it.
   */
  titlePanel?: (close: () => void) => ReactNode;
  /**
   * One quiet line under the title, and what a press on it opens: a
   * channel's next meeting, "Meets tomorrow at 6:30 PM" (#7689). One that
   * opens nothing is only words (a photo's when).
   */
  titleLine?: string;
  onTitleLine?: () => void;
  titleLineLabel?: string;
  /**
   * In `more`'s place: two buttons in one piece of glass, for a screen with
   * exactly two things to do.
   */
  pair?: readonly [HeaderTool, HeaderTool];
  /** The page's menu: the same entries a long press on the thing opens. */
  more?: readonly MenuEntry[];
};

/**
 * A channel's or a thread's mark before its title in a floating header's
 * pill: its symbol in a round fill, a face's size, so a channel's pill and
 * a person's (their face) line up.
 */
export function TitleMark({
  symbol,
  label,
}: {
  symbol: SymbolName;
  /** Read out, when the mark says something the title doesn't. */
  label?: string;
}) {
  return (
    <View
      accessible={label !== undefined}
      accessibilityLabel={label}
      style={styles.mark}
    >
      <Symbol name={symbol} size="small" tint={color.textMuted} />
    </View>
  );
}

/** The most of the screen a title's panel takes before it scrolls. */
const PANEL_SHARE = 0.5;

/**
 * A conversation's header, floating over messages that scroll under it
 * (#7834; redrawn 2026-12-14 after Paul's device test, Paul's pick "one round
 * ··· on the right"): separate pieces of glass, as iOS draws its own bars.
 * The way back is a round glass button on its own, the title is centred in a
 * glass pill with `titleIcon` before it, and `more` is a round glass button.
 * Its screen puts Search first in `more`, and draws the blur under it
 * (`EdgeBlur`), since the glass is mostly clear. Changed 2026-12-23 (#8548):
 * Frapp Intelligence has two things to press and nothing for a ···, so its
 * header ends in a `pair`.
 *
 * The two sides share the width the pill
 * leaves, so the pill stays centred on the screen whichever buttons are
 * there. The row between the pieces is see-through, and so is it to a touch:
 * the messages under it take their own presses.
 */
export function FloatingHeader({
  title,
  thing,
  lead = "back",
  backTo,
  onLead,
  titleMark,
  titleIcon,
  onTitle,
  titleLabel,
  titleCue = "expand",
  titlePanel,
  titleLine,
  onTitleLine,
  titleLineLabel,
  pair,
  more,
}: FloatingHeaderProps) {
  const router = useRouter();
  // The app's one status mark, drawn with the buttons on the header in
  // front (`../shell/status-marks.tsx`).
  const marks = useHeaderMarks();
  const name = thing ?? title;
  const leadLabel =
    lead === "close"
      ? name
        ? closeLabel(name)
        : CONTROL_WORDS.close
      : backTo
        ? backLabel(backTo)
        : CONTROL_WORDS.back;
  const pill = useRef<View>(null);
  const [panelAt, setPanelAt] = useState<Box | null>(null);
  const closePanel = () => setPanelAt(null);
  const isDoor = Boolean(onTitle ?? titlePanel);
  const onDoor = () =>
    onTitle ? onTitle() : openBeside(pill.current, setPanelAt);
  const { height: frameHeight } = useWindowDimensions();
  return (
    <View pointerEvents="box-none" style={styles.floating}>
      <View
        pointerEvents="box-none"
        style={[styles.side, marks && !pair ? styles.sideMarked : null]}
      >
        {/* The button fills its round glass, which clips its press to the
            circle: a press lights the whole circle, never a square in it. */}
        <Glass style={styles.circle}>
          <IconButton
            surface="inGlass"
            symbol={lead}
            label={leadLabel}
            // Named for what it does: its label carries the page's own name.
            track={lead === "back" ? "Back" : "Close"}
            onPress={onLead ?? (() => router.back())}
          />
        </Glass>
      </View>
      {title ? (
        <Glass style={styles.pill}>
          {/* The whole pill is the door to a finger. To a screen reader it
              is the title, still a heading, then the door as a button named
              for where it leads, then the line under it. */}
          <Pressable
            ref={pill}
            accessible={false}
            disabled={!isDoor}
            onPress={onDoor}
            style={({ pressed }) => [
              styles.pillDoor,
              titleIcon ? styles.pillDoorMarked : null,
              (pressed || panelAt !== null) && styles.pillPressed,
            ]}
          >
            {titleIcon ?? null}
            <View style={styles.pillWords}>
              <View style={styles.pillTitleRow}>
                <Text
                  accessibilityRole="header"
                  accessibilityLabel={title}
                  numberOfLines={1}
                  // Beside a status mark a narrow phone's pill is a few
                  // points short of a mark, which is drawn smaller, not cut.
                  adjustsFontSizeToFit={titleMark !== undefined}
                  style={[styles.doorTitle, text("body", "semibold")]}
                >
                  {titleMark ?? emojiText(title, "body")}
                </Text>
                {isDoor ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={titleLabel ?? title}
                    accessibilityState={
                      titlePanel ? { expanded: panelAt !== null } : undefined
                    }
                    onPress={onDoor}
                    hitSlop={SMALL_SYMBOL_REACH}
                  >
                    <Symbol
                      name={titleCue}
                      size="small"
                      tint={color.textMuted}
                    />
                  </Pressable>
                ) : null}
              </View>
              {titleLine && onTitleLine ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={titleLineLabel ?? titleLine}
                  onPress={onTitleLine}
                  hitSlop={SMALL_SYMBOL_REACH}
                  style={({ pressed }) => pressed && styles.doorPressed}
                >
                  <Text numberOfLines={1} style={styles.titleLineText}>
                    {titleLine}
                  </Text>
                </Pressable>
              ) : titleLine ? (
                // A line that opens nothing is only words (a photo's when).
                <Text numberOfLines={1} style={styles.titleLineText}>
                  {titleLine}
                </Text>
              ) : null}
            </View>
          </Pressable>
        </Glass>
      ) : (
        <View style={styles.fill} />
      )}
      {titlePanel ? (
        <Beside
          at={panelAt}
          align="middle"
          label={titleLabel}
          onClose={closePanel}
          style={styles.panel}
        >
          <ScrollView
            style={{ maxHeight: frameHeight * PANEL_SHARE }}
            contentContainerStyle={styles.panelBody}
            alwaysBounceVertical={false}
            indicatorStyle={scrollbar.indicatorOnPhone}
          >
            {titlePanel(closePanel)}
          </ScrollView>
        </Beside>
      ) : null}
      <View
        pointerEvents="box-none"
        style={[
          styles.side,
          styles.sideEnd,
          // A pair's side is as wide as the pair; the way back's isn't
          // widened to match, so on a narrow phone the pill sits a little
          // left of the middle rather than cutting its words.
          marks
            ? pair
              ? styles.sidePairMarked
              : styles.sideMarked
            : pair
              ? styles.sidePair
              : null,
        ]}
      >
        {marks}
        {pair ? (
          <Glass style={styles.pair}>
            {pair.map((tool) => (
              <IconButton
                key={tool.symbol}
                surface="inGlass"
                symbol={tool.symbol}
                label={tool.label}
                track={tool.track}
                onPress={tool.onPress}
              />
            ))}
          </Glass>
        ) : more && more.length > 0 ? (
          <Glass style={styles.circle}>
            <MoreMenu
              surface="inGlass"
              label={name ? moreLabel(name) : CONTROL_WORDS.more}
              entries={more}
            />
          </Glass>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  doorPressed: { opacity: opacity.pressed },
  titleLineText: { ...text("meta"), color: color.textMuted },
  doorTitle: { flexShrink: 1, color: color.text },
  floating: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  // Each side takes half of what the pill leaves, at least its button: a
  // phone's layout gives a side no least width of its own, so a long title
  // would cover the way back.
  side: {
    flex: 1,
    minWidth: size.touch,
    flexDirection: "row",
    alignItems: "center",
  },
  // The mark before the menu stands off it as the header's pieces do.
  sideEnd: { justifyContent: "flex-end", gap: space[2] },
  // With the mark up, both sides keep room for two rounds, so the title
  // pill gives way and stays centred rather than the mark covering it.
  sideMarked: { minWidth: size.touch + space[2] + size.touch },
  sidePair: { minWidth: size.touch + size.touch },
  sidePairMarked: { minWidth: size.touch + space[2] + size.touch + size.touch },
  pair: {
    flexDirection: "row",
    height: size.touch,
    borderRadius: radius.full,
  },
  circle: {
    width: size.touch,
    height: size.touch,
    borderRadius: radius.full,
  },
  pill: { flexShrink: 1, minHeight: size.touch, borderRadius: radius.full },
  pillDoor: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.touch,
    paddingLeft: space[4],
    paddingRight: space[3.5],
  },
  // A face or a mark sits a step in from the pill's round end.
  pillDoorMarked: { paddingLeft: space[1] },
  pillPressed: { backgroundColor: color.fillActive },
  panel: { width: size.dialogPhone, padding: 0 },
  panelBody: { padding: space[4] },
  pillWords: { flexShrink: 1, paddingVertical: space[0.5] },
  pillTitleRow: { flexDirection: "row", alignItems: "center", gap: space[1] },
  mark: {
    width: size.faceMedium,
    height: size.faceMedium,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.fillActive,
  },
});
