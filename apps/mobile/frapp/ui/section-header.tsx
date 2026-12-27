import type { ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
} from "react-native";
import { useGuardedBySwipe } from "@repo/ui/phone/swipe-claim";
import { color, opacity, size, space, text } from "@repo/theme/phone";
import { useOwnInset } from "./edge";
import { emojiText } from "@repo/ui/phone/emoji";
import { holdHoverWord, useHoverWord } from "@repo/ui/phone/hover-word";
import { SECTION_HEADER_INK } from "./on-wash";
import { pressTag } from "@repo/ui/phone/press-name";
import { useAccent } from "@repo/ui/phone/around";
import { Symbol } from "@repo/ui/phone/symbol";
import { SMALL_SYMBOL_REACH, touchReach } from "@repo/ui/phone/touch";
import { UnreadCount } from "./unread-marks";

const TITLE = text("title", "bold");
const LINK = {
  label: text("label", "semibold"),
  meta: text("meta", "semibold"),
};

/**
 * A fold and a link are a line of words, 24 to 19 points tall. A touch
 * answers across 44 up and down, and a little to each side, for a title or
 * a link of one short word ("Done").
 */
const FOLD_REACH = touchReach(TITLE.lineHeight ?? 0, { sideways: space[2] });
const LINK_REACH = {
  label: touchReach(LINK.label.lineHeight ?? 0, { sideways: space[3] }),
  meta: touchReach(LINK.meta.lineHeight ?? 0, { sideways: space[3] }),
} as const;

type SectionHeaderProps = {
  /** Sentence case, never bold capitals. */
  title: string;
  /** Before the title: the dot of a stage's color. */
  lead?: ReactNode;
  /** "4 people · 1 done", or a number, in the fainter grey after the title. */
  count?: string | number;
  /**
   * A count that asks for action, in the warning colour: "Suggested tasks 5",
   * or of what is unread, as the bar wears it.
   */
  countTone?: "warn" | "unread";
  /** One quiet action at the trailing edge: a `LinkButton` ("Add people"). */
  action?: ReactNode;
  /** With `onFoldedChange`: whether the section is folded away. */
  folded?: boolean;
  /**
   * Makes the title fold the section, chevron after the name. The whole
   * line takes the finger; a screen reader still hears a heading, then the
   * fold as a button named for the section, open or folded.
   */
  onFoldedChange?: (folded: boolean) => void;
  /** The name of a shelf of rows, not of what is on the page: small and grey. */
  quiet?: boolean;
  /** The fold's recorded name (`press-name`); a title can be a member's words. */
  track?: string;
  /**
   * With `onFoldedChange`: the section's menu, from `useThingMenu` (a chat
   * category's New channel there, #7833). A long press on the heading
   * opens it, and a screen reader is offered its actions on the fold. The
   * caller draws the menu's `node`; this file can't import the menu, which
   * imports the sheet, which draws this header.
   */
  menu?: {
    onLongPress: ((event: GestureResponderEvent) => void) | undefined;
    actions: {
      accessibilityActions: { name: string; label: string }[];
      onAccessibilityAction: (event: AccessibilityActionEvent) => void;
    };
  };
};

/**
 * A section's title over its group: in sentence case, with a quieter
 * count after it and at most one quiet action at the trailing edge (the
 * boards' `.sec`; R3Phones, "People 4 people · 1 done"). An emoji in the
 * title (a chat category's name) draws in Noto, as `Row`'s and `Header`'s do,
 * and is still read out with the characters.
 */
export function SectionHeader({
  title,
  lead,
  count,
  countTone,
  action,
  folded = false,
  onFoldedChange,
  quiet = false,
  track = "Section heading",
  menu,
}: SectionHeaderProps) {
  // Inside a screen-wide swipe (the Chat list's), a slide that starts on
  // the heading is the swipe's, never a fold (`packages/ui/src/swipe-claim`).
  const fold =
    useGuardedBySwipe(
      onFoldedChange ? () => onFoldedChange(!folded) : undefined,
    ) ?? undefined;
  const inset = useOwnInset(size.screenInset);
  const titleStyle = [styles.title, quiet && styles.titleQuiet];
  const drawn = emojiText(title, quiet ? "label" : "title");
  return (
    <View style={[styles.header, { paddingHorizontal: inset }]}>
      {lead}
      {onFoldedChange ? (
        // As the page header's title door is built (`header.tsx`): one
        // press for a finger, two things for a screen reader, so a section
        // that folds keeps its heading.
        <Pressable
          {...pressTag(track)}
          accessible={false}
          hitSlop={FOLD_REACH}
          onPress={fold}
          onLongPress={menu?.onLongPress}
          style={styles.fold}
        >
          <Text
            accessibilityRole="header"
            accessibilityLabel={title}
            style={titleStyle}
            numberOfLines={1}
          >
            {drawn}
          </Text>
          <Pressable
            {...pressTag(track)}
            accessibilityRole="button"
            accessibilityLabel={title}
            accessibilityState={{ expanded: !folded }}
            hitSlop={SMALL_SYMBOL_REACH}
            onPress={fold}
            onLongPress={menu?.onLongPress}
            {...menu?.actions}
          >
            <Symbol
              name={folded ? "open" : "expand"}
              size="small"
              tint={color.textMuted}
            />
          </Pressable>
        </Pressable>
      ) : (
        // One element to a screen reader, named with the title's characters:
        // an emoji in it is an image that names nothing.
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel={title}
          style={styles.fold}
        >
          <Text style={titleStyle} numberOfLines={1}>
            {drawn}
          </Text>
        </View>
      )}
      {count === undefined ? null : countTone === "unread" ? (
        <UnreadCount count={Number(count)} />
      ) : (
        <Text
          style={[styles.count, countTone === "warn" && styles.countWarn]}
          numberOfLines={1}
        >
          {count}
        </Text>
      )}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

type LinkButtonProps = {
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  onPress: () => void;
  /** The type role of the line it sits in. */
  size?: "label" | "meta";
  /**
   * There is nothing for it to do right now ("Mark all read" with nothing
   * unread): it stays where it is, greyed, and a press does nothing.
   */
  disabled?: boolean;
  /**
   * Why it can't be done yet, as `Button`'s: greyed, and a press says the
   * reason instead of acting. `null` or absent: it can be done.
   */
  unmet?: string | null;
  /** What a press does, for a screen reader, where the label doesn't say. */
  hint?: string;
  /** In the ink of a page's view word, which it stands beside. */
  plain?: boolean;
  /** It goes to a page of its own: quiet, with a row's chevron. */
  opens?: boolean;
};

/**
 * The quiet worded action a section header, a sheet or an empty line
 * carries: a link in the chapter's colour, which is what the colour is for.
 */
export function LinkButton({
  label,
  track,
  onPress,
  size: role = "label",
  disabled = false,
  unmet = null,
  hint,
  plain = false,
  opens = false,
}: LinkButtonProps) {
  const accent = useAccent();
  const { anchor, show: say, node: reason } = useHoverWord();
  holdHoverWord(unmet);
  const greyed = disabled || unmet !== null;
  const ink = opens ? color.textMuted : plain ? color.text : accent.text;
  // Inside a screen-wide swipe, a slide that starts on the link is the
  // swipe's, never a press (`packages/ui/src/swipe-claim`).
  const press =
    useGuardedBySwipe(unmet === null ? onPress : () => say(unmet)) ?? undefined;
  return (
    // As `Button`'s: the reason is placed beside this view, and `collapsable`
    // keeps it measurable on Android.
    <View ref={anchor} collapsable={false}>
      <Pressable
        {...pressTag(track ?? label, greyed ? "greyed" : undefined)}
        accessibilityRole="link"
        accessibilityLabel={label}
        accessibilityHint={unmet ?? hint}
        accessibilityState={{ disabled: greyed }}
        disabled={disabled}
        hitSlop={LINK_REACH[role]}
        onPress={press}
        style={({ pressed }) => [
          opens && styles.linkOpens,
          pressed && unmet === null && styles.linkPressed,
        ]}
      >
        <Text
          style={[
            role === "label" ? styles.link : styles.linkMeta,
            { color: greyed ? color.textOff : ink },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
        {opens ? <Symbol name="open" size="small" tint={ink} /> : null}
      </Pressable>
      {reason}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: size.controlSmall,
  },
  fold: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    flexShrink: 1,
  },
  title: { ...TITLE, color: SECTION_HEADER_INK.title },
  titleQuiet: { ...text("label", "semibold"), color: SECTION_HEADER_INK.count },
  count: { ...text("label"), color: SECTION_HEADER_INK.count, flexShrink: 1 },
  countWarn: { color: color.warn },
  action: { marginLeft: "auto" },
  link: LINK.label,
  linkMeta: LINK.meta,
  linkOpens: { flexDirection: "row", alignItems: "center", gap: space[0.5] },
  linkPressed: { opacity: opacity.pressed },
});
