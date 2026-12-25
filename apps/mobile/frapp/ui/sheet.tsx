import {
  Children,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ReduceMotion,
  type ExitAnimationsValues,
  runOnJS,
  SlideInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  type SheetCloseHow,
  SheetRecord,
  useSheetCloseHow,
} from "@repo/hooks/sheet-record";
import { CONTROL_WORDS } from "@repo/validation";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import {
  color,
  curve,
  lift,
  lifted,
  motion,
  radius,
  scrollbar,
  size,
  space,
  text,
} from "@repo/theme/phone";
import type { MainAction } from "./action-bar";
import { Button, IconButton } from "./button";
import { EdgeTaken } from "./edge";
import { Layer } from "./layer";
import { pressTag } from "./press-name";
import { useUi } from "./provider";
import { LinkButton } from "./section-header";
import { Symbol, type SymbolName } from "./symbol";
import { useUnsavedGuard } from "./unsaved-guard";

/** How far down a drag must go, or how fast, before letting go closes the sheet. */
const CLOSE_DISTANCE = size.floatingBar;
const CLOSE_VELOCITY = 900;

/**
 * A sheet's commit: the form's one main action, the same shape as the
 * action bar's on a screen, and red where it destroys (Remove).
 */
export type SheetCommit = MainAction & { danger?: boolean };

type SheetProps = {
  open: boolean;
  onClose: () => void;
  /**
   * The sheet's heading, in its one style at the head: what is picked
   * ("Sort by", "Status", R8Phones, R9bPhones) or what the form makes ("Log
   * hours"). The way out sits after it, so the title is read first (Paul,
   * 2026-12-19): the round glass X on a sheet that isn't a form (Paul,
   * 2026-12-17 and 2026-12-18: a pick saves as it is tapped, so there is
   * nothing to finish), a quiet Cancel in the chapter's colour on a form.
   * A form's title takes a second line when it needs one, since it often
   * carries a name. A sheet headed by its own thing (the plus, a file's
   * menu) passes none, and `label` instead.
   */
  title?: string;
  /** One quiet line under the title: whose, or for what ("Due Friday"). */
  meta?: string;
  /** What the sheet is, for a screen reader, when it has no title: "New". */
  label?: string;
  /**
   * The name it is recorded under when it opens and closes (#8313), when
   * its title or label is built at runtime (a member's name). Fixed wording
   * needs none: the title, else the label, is the name.
   */
  track?: string;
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
   * only when what is in it scrolls by itself: a `SheetList`, a FlatList, a
   * SectionList, or a scroll view with props of its own.
   */
  scrolls?: boolean;
  /**
   * Where what is in it starts. `inset` (the default): at the sheet's 14 pt
   * edge, the head's, so a field, a line of words, a group and a section
   * heading all line up under the title, and a group, a heading or an
   * error card adds no inset of its own (#8192). `flush`: at the sheet's
   * own sides, for rows that reach them and carry the inset inside
   * themselves (a menu's, a picker's, a grid of photos).
   */
  edge?: "inset" | "flush";
  /**
   * Set on a sheet that holds a form: whether it holds work that closing
   * would throw away. The head then has Cancel in the X's place, and
   * Cancel, the grabber's Close action, a tap outside, a drag down or
   * Android's back ask "Discard your changes?" before losing it (2026-12-14:
   * a close button shut four forms unsaved). Leave it out on a sheet where
   * picking is the commit.
   */
  changed?: boolean;
  /**
   * Set while what the form holds is being sent and it can't be left: Cancel
   * is greyed, and every other way out does nothing until that finishes, as
   * web's `Dialog`'s.
   */
  busy?: boolean;
  /**
   * Pass false on a form that words its own way out beside its commit
   * ("Not now", "Keep it open"): a Cancel as well would be a second way of
   * saying no, and where the first one saves an answer, a different one.
   * And on a step inside a form that has its own way back (the invite's
   * role list): Cancel there would read as leaving the step, and closes
   * the whole sheet.
   */
  cancel?: boolean;
  /**
   * Set while the sheet shows a step inside it (Who can see, over the
   * folders of Add to Documents, #8555): the way back to what it was opened
   * for, before the title. Android's back takes it too; every other way out
   * still closes the sheet.
   */
  onStepBack?: () => void;
  /**
   * The form's commit, at the sheet's foot: one main pill in the middle
   * with its options beside it, as the action bar draws a screen's
   * (Paul, 2026-12-17). It stays outside the scroll and above
   * the keyboard.
   */
  commit?: SheetCommit;
  /** Quiet buttons beside the commit, at its leading side. */
  options?: ReactNode;
  /**
   * A colour the head is painted in, under the handle, for a sheet that
   * leads with a band of its own (a member's profile, in their title's
   * colour: `member-sheet.tsx`). What is in it carries the band on.
   */
  band?: string | null;
  children: ReactNode;
};

/**
 * A sheet over what is under it: a pick, a short form, a thing's details,
 * or the plus (R10Phones, R9bPhones). Solid, like every layer that is read
 * (Paul, 2026-12-01). It draws the three parts every sheet shares, so no
 * sheet lays them out by hand (#8192):
 *
 * - the head: the handle and the title, which a drag anywhere on pulls
 *   down;
 * - the body, at the sheet's one edge, scrolling;
 * - the foot: a form's commit, above the keyboard.
 *
 * It closes by the control after its title (a pick sheet's glass X, a
 * form's Cancel), a tap outside, a drag down on its head, Android's back
 * button, or a screen reader's escape gesture. Assistive technology can
 * also activate the grabber, which is a Close button to it on every sheet
 * and takes no tap from a finger. A form passes `changed`, so a close that
 * would lose what was typed asks first (Paul, 2026-12-17).
 *
 * It looks lifted off the dim (`lift.onDim`, the `sheet` shadow and its
 * light along the top edge), and rises with a small settle past its rest
 * (`curve.pop`); Reduce Motion fades it instead (Paul, 2026-12-18).
 */
export function Sheet({
  open,
  onClose,
  title,
  meta,
  label,
  track,
  height = "fit",
  scrolls = true,
  edge = "inset",
  changed,
  busy = false,
  cancel = true,
  onStepBack,
  commit,
  options,
  band = null,
  children,
}: SheetProps) {
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const guard = useUnsavedGuard({ changed: changed === true });
  const isForm = changed !== undefined || commit !== undefined;
  // How the member closed it, for the record of its closing (#8313). A
  // close its owner makes (a commit, a pick) stays "app".
  const { closeHowRef, markClose } = useSheetCloseHow();
  const closeBy = (way: SheetCloseHow) => {
    if (busy) return;
    guard.attempt(() => {
      markClose(way);
      onClose();
    });
  };
  const close = () => closeBy("back");
  const closeByDrag = () => closeBy("drag");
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
  // A drag that closes lets the sheet go from where the finger left it: its
  // slide away starts there, not again from its resting place (#8192).
  const dragged = useSharedValue(0);
  useEffect(() => {
    if (open) dragged.set(0);
  }, [open, dragged]);
  const asks = changed === true;
  const drag = Gesture.Pan()
    .onChange((event) => {
      dragged.set(Math.max(0, event.translationY));
    })
    .onEnd((event) => {
      const far =
        event.translationY > CLOSE_DISTANCE || event.velocityY > CLOSE_VELOCITY;
      if (far) runOnJS(closeByDrag)();
      // Work to lose: back up while it asks. Going: stay where it was let go,
      // and come back up only if its owner keeps it open (a send in flight).
      dragged.set(
        far && !asks
          ? withDelay(
              motion.context.duration,
              withTiming(0, { duration: motion.standard.duration }),
            )
          : withTiming(0, { duration: motion.standard.duration }),
      );
    });
  const slideAway = (values: ExitAnimationsValues) => {
    "worklet";
    return {
      initialValues: { transform: [{ translateY: dragged.get() }] },
      animations: {
        transform: [
          {
            translateY: withTiming(values.currentHeight, {
              duration: motion.standard.duration,
              reduceMotion: ReduceMotion.Never,
            }),
          },
        ],
      },
    };
  };
  const follow = useAnimatedStyle(() => ({
    transform: [{ translateY: dragged.get() }],
  }));
  if (!open) return null;
  const inset = edge === "inset";
  const foot = typing ? space[2] : Math.max(insets.bottom, space[6]);
  const body = (
    <EdgeTaken.Provider value={inset}>
      <SheetFoot.Provider value={commit ? 0 : foot}>
        {children}
      </SheetFoot.Provider>
    </EdgeTaken.Provider>
  );
  return (
    <>
      {/* A `short` sheet stands where the keyboard would, so what was
          pressed stays readable above it: its dim doesn't blur. */}
      <SheetRecord
        name={track ?? title ?? label ?? "Sheet"}
        closeHowRef={closeHowRef}
      />
      <Layer
        onBack={onStepBack ?? close}
        onGone={onClose}
        onOutside={() => closeBy("outside")}
        sharp={height === "short"}
      >
        {/* The sheet rides above the keyboard, so a search line or a field in
          it is never typed into blind. */}
        <KeyboardAvoidingArea style={styles.dock} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.sheet,
              height !== "fit" && HEIGHT[height],
              { paddingBottom: foot },
              follow,
            ]}
            // Less motion asked for: the sheet fades in place instead of
            // travelling. The provider's setting is live; Reanimated's own is
            // the one the app launched with.
            entering={
              reduceMotion
                ? FadeIn.duration(motion.context.duration).reduceMotion(
                    ReduceMotion.Never,
                  )
                : SlideInDown.duration(motion.context.duration)
                    .easing(Easing.bezier(...curve.pop))
                    .reduceMotion(ReduceMotion.Never)
            }
            exiting={
              reduceMotion
                ? FadeOut.duration(motion.standard.duration).reduceMotion(
                    ReduceMotion.Never,
                  )
                : slideAway
            }
            accessibilityViewIsModal
            accessibilityLabel={title ?? label}
            onAccessibilityEscape={close}
          >
            <GestureDetector gesture={drag}>
              <View
                testID="sheet-head"
                style={
                  band !== null && [styles.band, { backgroundColor: band }]
                }
              >
                <View
                  style={styles.handle}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={CONTROL_WORDS.close}
                  accessibilityActions={[{ name: "activate" }]}
                  onAccessibilityAction={(event) => {
                    if (event.nativeEvent.actionName === "activate")
                      closeBy("x");
                  }}
                >
                  <View style={styles.grab} />
                </View>
                {title ? (
                  <View style={styles.head}>
                    {onStepBack ? (
                      <View style={styles.stepBack}>
                        <IconButton
                          symbol="back"
                          label={CONTROL_WORDS.back}
                          track="Sheet step back"
                          onPress={onStepBack}
                        />
                      </View>
                    ) : null}
                    <View style={styles.headWords}>
                      <Text
                        style={styles.title}
                        accessibilityRole="header"
                        numberOfLines={isForm ? 2 : 1}
                      >
                        {title}
                      </Text>
                      {meta ? (
                        <Text style={styles.meta} numberOfLines={2}>
                          {meta}
                        </Text>
                      ) : null}
                    </View>
                    {isForm ? (
                      cancel ? (
                        <LinkButton
                          label={CONTROL_WORDS.cancel}
                          track="Cancel sheet"
                          disabled={busy}
                          onPress={() => closeBy("cancel")}
                        />
                      ) : null
                    ) : (
                      <IconButton
                        surface="glass"
                        symbol="close"
                        label={CONTROL_WORDS.close}
                        track="Close sheet"
                        onPress={() => closeBy("x")}
                      />
                    )}
                  </View>
                ) : null}
              </View>
            </GestureDetector>
            {scrolls ? (
              <ScrollView
                testID="sheet-body"
                style={styles.body}
                contentContainerStyle={inset && styles.inset}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                indicatorStyle={scrollbar.indicatorOnPhone}
              >
                {body}
              </ScrollView>
            ) : (
              <View
                testID="sheet-body"
                style={[
                  styles.fixedBody,
                  height !== "fit" && styles.filling,
                  inset && styles.inset,
                ]}
              >
                {body}
              </View>
            )}
            {commit ? (
              <View style={styles.foot} testID="sheet-foot">
                {options}
                <Button
                  variant={commit.danger ? "danger" : "main"}
                  label={commit.label}
                  track={commit.track}
                  onPress={commit.onPress}
                  symbol={commit.symbol}
                  unmet={commit.unmet}
                  pending={commit.pending}
                />
              </View>
            ) : null}
            {/* The sheet's fill carried on below the screen's edge, so its
                settle past rest never shows the dim under its foot. */}
            <View
              style={[styles.skirt, { height: screenHeight * SKIRT_SHARE }]}
              pointerEvents="none"
            />
          </Animated.View>
        </KeyboardAvoidingArea>
      </Layer>
      {guard.dialog}
    </>
  );
}

/** The room a sheet keeps under what is in it; none where a commit has it. */
const SheetFoot = createContext(0);

/** How many rows are left in view above the one a list opens at. */
const ROWS_ABOVE = 3;

/**
 * The rows of a sheet whose list scrolls by itself (`scrolls={false}`): under
 * tabs that stay put, or opened at one of them. They scroll on to the sheet's
 * bottom edge, and the room the sheet keeps there is under the last of them.
 */
export function SheetList({
  children,
  opensAt = -1,
}: {
  children: ReactNode;
  /** The place, from 0, of a row to have in view as the list opens. */
  opensAt?: number;
}) {
  const foot = useContext(SheetFoot);
  const list = useRef<ScrollView>(null);
  const laidOut = useRef<{
    viewport?: number;
    content?: number;
    row?: { y: number; height: number };
    placed?: boolean;
  }>({});
  // Once, when all three are known, and no further than the last row: past
  // the end an iPhone would show nothing.
  const place = (change: typeof laidOut.current) => {
    const { viewport, content, row, placed } = Object.assign(
      laidOut.current,
      change,
    );
    if (placed || !viewport || !content || !row) return;
    laidOut.current.placed = true;
    const y = Math.min(row.y - ROWS_ABOVE * row.height, content - viewport);
    if (y > 0) list.current?.scrollTo({ y, animated: false });
  };
  return (
    <ScrollView
      ref={list}
      testID="sheet-list"
      style={{ marginBottom: -foot }}
      contentContainerStyle={{ paddingBottom: foot }}
      onLayout={({ nativeEvent }) =>
        place({ viewport: nativeEvent.layout.height })
      }
      onContentSizeChange={(_width, content) => place({ content })}
      keyboardShouldPersistTaps="handled"
      indicatorStyle={scrollbar.indicatorOnPhone}
    >
      <View accessibilityRole="list">
        {Children.map(children, (row, index) =>
          index === opensAt ? (
            <View
              onLayout={({ nativeEvent }) => place({ row: nativeEvent.layout })}
            >
              {row}
            </View>
          ) : (
            row
          ),
        )}
      </View>
    </ScrollView>
  );
}

export type QuickAction = {
  key: string;
  label: string;
  /** Unused: a quick action is named by its `key` (#8313). */
  track?: string;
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
          {...pressTag(action.key)}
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

/**
 * How tall the skirt under a sheet's foot is, as a share of the screen.
 * A sheet rises from below the screen, so `curve.pop` carries it past its
 * rest by about 4.3% of the screen's height; a tenth leaves room to spare.
 */
const SKIRT_SHARE = 0.1;

/** The heights a sheet may stand at besides fitting what is in it. */
const HEIGHT = StyleSheet.create({
  short: { height: SHORT_SHEET_HEIGHT },
  tall: { height: "85%" },
});

const styles = StyleSheet.create({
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
    ...lifted("onDim", "sheet"),
    // A long list scrolls inside the sheet; the screen's top stays in view.
    maxHeight: "85%",
  },
  // A band runs to the sheet's rounded top edge, in its corners. Not by
  // clipping the sheet: that would clip its skirt and its shadow too.
  band: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
  skirt: {
    position: "absolute",
    top: "100%",
    left: 0,
    right: 0,
    backgroundColor: lift.onDim.fill,
  },
  // Sized by what is in it, shrinking to fit under the sheet's 85%.
  body: { flexGrow: 0, flexShrink: 1 },
  // A body that scrolls by itself still shrinks under the 85%, and a sheet
  // of a fixed height gives it what the head and the foot leave.
  fixedBody: { flexShrink: 1, minHeight: 0 },
  // A sheet of a set height gives its list all the room under the head, so
  // a list that fills (`flex: 1`) has a height to fill.
  filling: { flexGrow: 1 },
  inset: { paddingHorizontal: size.screenInset },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.controlLarge,
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  headWords: { flex: 1 },
  // The arrow stands at the sheet's edge; its reach goes past it.
  stepBack: { marginLeft: -space[3], marginRight: -space[3] },
  title: { ...text("title"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  // Wraps, so at a large text size the commit drops under its options rather
  // than off the edge.
  foot: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: space[1.5],
    paddingTop: space[3],
    paddingHorizontal: size.screenInset,
  },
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
