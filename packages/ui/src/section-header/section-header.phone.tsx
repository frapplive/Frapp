import { size as sizes, space, text } from "@repo/theme/phone";
import type { ReactNode } from "react";
import {
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useOwnInset } from "../edge/edge.phone";
import { emojiText } from "../emoji/emoji.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { useGuardedBySwipe } from "../swipe-claim/swipe-claim.phone";
import { Symbol } from "../symbol/symbol.phone";
import { SMALL_SYMBOL_REACH, touchReach } from "../touch/touch.phone";
import { UnreadCount } from "../unread/unread.phone";
import { sectionHeaderLook } from "./section-header.look";
import {
  FOLD_TRACK,
  type SectionHeaderProps as Said,
} from "./section-header.model";

const ui = phoneLook(sectionHeaderLook);

/** A title is a line of words, and a touch on one that folds answers over 44. */
const reachOf = (role: "title" | "label") =>
  touchReach(text(role).lineHeight ?? 0, { sideways: space[2] });
const REACH = { title: reachOf("title"), label: reachOf("label") } as const;

/**
 * A section's title over its group, with a quieter count after it and at most
 * one quiet action at the far edge. An emoji in the title (a chat category's
 * name) is a drawing, and is still read out with the words.
 */
export function SectionHeader({
  title,
  size = "title",
  lead,
  count,
  countTone,
  add,
  action,
  folded = false,
  onFoldedChange,
  track = FOLD_TRACK,
  menu,
}: Said & {
  /** Before the title: the dot of a stage's color. */
  lead?: ReactNode;
  /**
   * With `onFoldedChange`: the section's menu, from `useThingMenu` (a chat
   * category's New channel there, #7833). A long press on the heading opens
   * it, and a screen reader is offered its actions on the fold. The caller
   * draws the menu's `node`.
   */
  menu?: {
    onLongPress: ((event: GestureResponderEvent) => void) | undefined;
    actions: {
      accessibilityActions: { name: string; label: string }[];
      onAccessibilityAction: (event: AccessibilityActionEvent) => void;
    };
  };
}) {
  // Inside a screen-wide swipe (the Chat list's), a slide that starts on the
  // heading is the swipe's, never a fold (`swipe-claim`).
  const fold =
    useGuardedBySwipe(
      onFoldedChange ? () => onFoldedChange(!folded) : undefined,
    ) ?? undefined;
  const inset = useOwnInset(sizes.screenInset);
  const frame = ui("frame");
  const name = ui("name");
  const words = ui("title", { size: size === "label" ? size : undefined });
  const drawn = emojiText(title, size);
  return (
    <View
      {...frame}
      style={[frame.style, styles.frame, { paddingHorizontal: inset }]}
    >
      <View {...ui("head")}>
        {lead}
        {onFoldedChange ? (
          // One press for a finger, two things for a screen reader, so a section
          // that folds keeps its heading.
          <Pressable
            {...pressTag(track)}
            {...name}
            accessible={false}
            hitSlop={REACH[size]}
            onPress={fold}
            onLongPress={menu?.onLongPress}
          >
            <Text
              {...words}
              accessibilityRole="header"
              accessibilityLabel={title}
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
                tint={colorsOf(name).color}
              />
            </Pressable>
          </Pressable>
        ) : (
          // One element to a screen reader, named with the title's characters:
          // an emoji in it is an image that names nothing.
          <View
            {...name}
            accessible
            accessibilityRole="header"
            accessibilityLabel={title}
          >
            <Text {...words} numberOfLines={1}>
              {drawn}
            </Text>
          </View>
        )}
        {count === undefined ? null : countTone === "unread" ? (
          <UnreadCount count={Number(count)} />
        ) : (
          <Text {...ui("count", { tone: countTone })} numberOfLines={1}>
            {count}
          </Text>
        )}
        {add}
      </View>
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // React Native packs the lines of a box that wraps at its top, where CSS
  // stretches the only one: the words stay centered in the heading's height.
  frame: { alignContent: "center" },
  action: { marginLeft: "auto", maxWidth: "100%" },
});
