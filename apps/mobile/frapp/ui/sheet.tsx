import { type ReactNode, useEffect, useState } from "react";
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  FadeIn,
  FadeOut,
  ReduceMotion,
  runOnJS,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CONTROL_WORDS } from "@repo/validation";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { color, motion, radius, scrollbar, size, space, text } from "../theme";
import { Layer } from "./layer";
import { useUi } from "./provider";
import { LinkButton } from "./section-header";
import { Symbol, type SymbolName } from "./symbol";
import { useUnsavedGuard } from "./unsaved-guard";
import { PHONE_WORDS } from "./words";

/** How far down a drag must go, or how fast, before letting go closes the sheet. */
const CLOSE_DISTANCE = size.floatingBar;
const CLOSE_VELOCITY = 900;

type SheetProps = {
  open: boolean;
  onClose: () => void;
  /**
   * What is being picked, drawn at the head with Done beside it: "Sort by",
   * "Status" (R8Phones, R9bPhones). A sheet headed by its own thing (the
   * plus, a file's menu) passes none.
   */
  title?: string;
  /** What the sheet is, for a screen reader, when it has no title: "New". */
  label?: string;
  /**
   * How tall it stands. `fit` (the default) is as tall as what is in it, up
   * to 85% of the screen. `short` stands at about 37%, where the keyboard
   * would be, so what was pressed stays in view above it (a message's
   * press-and-hold, R6Phones); `tall` stands at 85% whatever is in it, for a
   * list that fills it (the emoji picker). Either way what is in it
   * scrolls.
   */
  height?: "fit" | "short" | "tall";
  /**
   * The sheet scrolls what is in it, so a long list reaches its last row
   * whoever opens it (a chapter's 30 roles ran under the bottom edge in
   * four sheets that forgot their own scroll view, 2026-12-14). Pass false
   * only when what is in it scrolls by itself: a FlatList, a SectionList,
   * or a scroll view with props of its own.
   */
  scrolls?: boolean;
  /**
   * Set on a sheet that holds a form: whether it holds work that closing
   * would throw away. The head then has no Done (the form's own button
   * saves), and a tap outside, a drag down or Android's back ask "Discard
   * your changes?" before losing it (2026-12-14: Done closed four forms
   * unsaved). Leave it out on a sheet where picking is the commit.
   */
  changed?: boolean;
  /**
   * A colour the head is painted in, under the handle, for a sheet that
   * leads with a band of its own (a member's profile, in their title's
   * colour: `member-sheet.tsx`). What is in it carries the band on.
   */
  band?: string | null;
  children: ReactNode;
};

/**
 * A short sheet over what is under it: one pick, or the plus (R10Phones,
 * R9bPhones). Solid, like every layer that is read (Paul, 2026-12-01). A
 * page with sections to fill in is a pushed screen, never a sheet
 * (rulebook § 8).
 *
 * It closes by a tap outside, a drag down on the handle, Android's back
 * button, a screen reader's escape gesture, or Done when it has a title. It
 * carries no Cancel and no Save: picking is the commit (rulebook § 4). A
 * sheet holding a short form passes `changed`, which drops Done and asks
 * before a close would lose what was typed.
 */
export function Sheet({
  open,
  onClose,
  title,
  label,
  height = "fit",
  scrolls = true,
  changed,
  band = null,
  children,
}: SheetProps) {
  const insets = useSafeAreaInsets();
  const guard = useUnsavedGuard({ changed: changed === true });
  const isForm = changed !== undefined;
  const close = () => guard.attempt(onClose);
  const { reduceMotion } = useUi();
  // Over the keyboard the sheet's foot rests on it: the home indicator's
  // room is under the keyboard then, and counting it again leaves a dead
  // band above the keys.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () =>
      setTyping(true),
    );
    const hidden = Keyboard.addListener("keyboardDidHide", () =>
      setTyping(false),
    );
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  const dragged = useSharedValue(0);
  const drag = Gesture.Pan()
    .onChange((event) => {
      dragged.set(Math.max(0, event.translationY));
    })
    .onEnd((event) => {
      if (
        event.translationY > CLOSE_DISTANCE ||
        event.velocityY > CLOSE_VELOCITY
      ) {
        runOnJS(close)();
      }
      dragged.set(withTiming(0, { duration: motion.standard.duration }));
    });
  const follow = useAnimatedStyle(() => ({
    transform: [{ translateY: dragged.get() }],
  }));
  if (!open) return null;
  return (
    <>
      <Layer onBack={close}>
        <Animated.View
          style={styles.scrim}
          entering={FadeIn.duration(motion.standard.duration)}
          exiting={FadeOut.duration(motion.standard.duration)}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel={CONTROL_WORDS.close}
            onPress={close}
          />
        </Animated.View>
        {/* The sheet rides above the keyboard, so a search line or a field in
          it is never typed into blind (P7.2). */}
        <KeyboardAvoidingArea style={styles.dock} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.sheet,
              band !== null && styles.banded,
              height !== "fit" && HEIGHT[height],
              {
                paddingBottom: typing
                  ? space[2]
                  : Math.max(insets.bottom, space[6]),
              },
              follow,
            ]}
            // Less motion asked for: the sheet fades in place instead of
            // travelling. The provider's setting is live; Reanimated's own is
            // the one the app launched with.
            entering={(reduceMotion ? FadeIn : SlideInDown)
              .duration(motion.context.duration)
              .reduceMotion(ReduceMotion.Never)}
            exiting={(reduceMotion ? FadeOut : SlideOutDown)
              .duration(motion.standard.duration)
              .reduceMotion(ReduceMotion.Never)}
            accessibilityViewIsModal
            accessibilityLabel={title ?? label}
            onAccessibilityEscape={close}
          >
            <GestureDetector gesture={drag}>
              <View
                style={[
                  styles.handle,
                  band !== null && { backgroundColor: band },
                ]}
              >
                <View style={styles.grab} />
              </View>
            </GestureDetector>
            {title ? (
              <View style={styles.head}>
                <Text
                  style={styles.title}
                  accessibilityRole="header"
                  numberOfLines={1}
                >
                  {title}
                </Text>
                {isForm ? null : (
                  <LinkButton label={PHONE_WORDS.done} onPress={close} />
                )}
              </View>
            ) : null}
            {scrolls ? (
              <ScrollView
                testID="sheet-body"
                style={styles.body}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                indicatorStyle={scrollbar.indicatorOnPhone}
              >
                {children}
              </ScrollView>
            ) : (
              children
            )}
          </Animated.View>
        </KeyboardAvoidingArea>
      </Layer>
      {guard.dialog}
    </>
  );
}

export type QuickAction = {
  key: string;
  label: string;
  symbol: SymbolName;
  onPress: () => void;
};

/**
 * The plus sheet's grid: the things a member starts most, three to a row,
 * each a round tile with its words under it (R10Phones, "The plus").
 */
export function QuickActions({ actions }: { actions: readonly QuickAction[] }) {
  return (
    <View style={styles.grid}>
      {actions.map((action) => (
        <Pressable
          key={action.key}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          style={styles.cell}
        >
          {({ pressed }) => (
            <>
              <View style={[styles.tile, pressed && styles.tilePressed]}>
                <Symbol name={action.symbol} size="large" />
              </View>
              <Text style={styles.cellLabel} numberOfLines={1}>
                {action.label}
              </Text>
            </>
          )}
        </Pressable>
      ))}
    </View>
  );
}

/**
 * A `short` sheet's share of the screen: about where a phone's keyboard
 * reaches (R6Phones; Paul, 2026-11-18: a message's options "should just
 * replace the keyboard"). The timeline reads it to keep a held message
 * above the sheet (#6990).
 */
const SHORT_SHEET_HEIGHT = "37%";
export const SHORT_SHEET_SHARE = parseFloat(SHORT_SHEET_HEIGHT) / 100;

/** The heights a sheet may stand at besides fitting what is in it. */
const HEIGHT = StyleSheet.create({
  short: { height: SHORT_SHEET_HEIGHT },
  tall: { height: "85%" },
});

const styles = StyleSheet.create({
  scrim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: color.scrim,
  },
  dock: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderTopWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.raised,
    // A long list scrolls inside the sheet; the screen's top stays in view.
    maxHeight: "85%",
  },
  // A band runs to the sheet's rounded top edge, so its corners clip it.
  banded: { overflow: "hidden" },
  // Sized by what is in it, shrinking to fit under the sheet's 85%.
  body: { flexGrow: 0, flexShrink: 1 },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.controlLarge,
    paddingHorizontal: size.screenInset,
  },
  title: { flex: 1, ...text("title"), color: color.text },
  handle: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: space[2],
    paddingBottom: space[2],
  },
  grab: {
    width: size.grabWidth,
    height: size.grabHeight,
    borderRadius: radius.bar,
    backgroundColor: color.sheetGrabber,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: space[5],
    paddingTop: space[4],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  cell: { width: "33.333%", alignItems: "center", gap: space[2] },
  tile: {
    width: size.quickAction,
    height: size.quickAction,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.fillActive,
  },
  tilePressed: { backgroundColor: color.held },
  cellLabel: { ...text("meta", "semibold"), color: color.text },
});
