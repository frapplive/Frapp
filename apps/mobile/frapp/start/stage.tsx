import {
  Children,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AccessibilityInfo,
  Keyboard,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { HouseFrame, HouseView } from "@repo/house-scene/view";
import { START_WORDS } from "@repo/validation";
import { useKeyboardRoom } from "@/lib/keyboard";
import { FrappLockup } from "@repo/ui/phone/frapp-lockup";
import { useHouse } from "../house/house";
import { layer, motion, opacity, size, space, timing } from "@repo/theme/phone";
import { useAndroidBack } from "@repo/ui/phone/android-back";
import { IconButton } from "@repo/ui/phone/icon-button";
import { useHoldContent } from "@repo/ui/phone/hold-content";
import { MoreMenu, type MenuEntry } from "@repo/ui/phone/menu";
import { OnHouseProvider } from "@repo/ui/phone/stands-on";
import { useUi } from "@repo/ui/phone/around";
import { useAway } from "./away";
import { Shade } from "./shade";

/** Between the last thing in the panel and the keyboard. */
const OVER_KEYBOARD = space[3.5];
/** Between one thing in the panel and the next. */
const GAP = space[3.5];
/** The strip along the top, with Back or Frapp's name in it. */
const BAR = size.touch + space[2];
/** How far into the screen the buttons in its top corners come. */
const CORNER = space[3] + size.touch;

type Typing = {
  /** How far up the keyboard is, 0 to 1. */
  open: SharedValue<number>;
  up: boolean;
  /** Whether this step has a field that opens the keyboard. */
  typed: boolean;
  /** Says how much room this takes, which the keyboard takes back. */
  takes: (id: string, height: number) => void;
};

const TypingContext = createContext<Typing | null>(null);

/**
 * One step of the screens before the app, over the house (`useHouse`): what it
 * says and asks in one panel at the foot, and the house in the space above.
 *
 * **The keyboard.** The panel rests above the home bar, and rises only by what
 * the keyboard needs beyond that, on every frame of its movement, so a field is
 * never under it and never floats over it. What isn't needed to type (`Aside`)
 * steps away as the keyboard comes, and the house is told once, as the keyboard
 * starts to move, where the space above will be when it has. It gets there
 * after the words, so they bring the dark they are read on with them (`Shade`).
 * A step that opens the keyboard itself (`typed`) says so, and the house waits
 * for it: one move, and not one for the words and another for the keyboard.
 *
 * **Walking.** The words wait while you walk into a room, and a tap gets you
 * there now. Between the street and the door they are up at once.
 */
export function Stage({
  step,
  label,
  view,
  typed = false,
  brand = false,
  back = null,
  menu,
  above,
  children,
}: {
  /** Names this step among the others on its screen. */
  step: string;
  /** What this step is, for a screen reader: its title, where it has one. */
  label: string;
  /** What the house shows. Null leaves it as it is, or away if it isn't up. */
  view: HouseView | null;
  /** This step has a field that opens the keyboard as it comes up. */
  typed?: boolean;
  /** Frapp's mark and name at the top, outside the house. */
  brand?: boolean;
  back?: (() => void) | null;
  /** The account's menu, in the corner. */
  menu?: readonly MenuEntry[];
  /** Over the panel, with its foot on it: a search's results. */
  above?: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { reduceMotion, screenReader } = useUi();
  const away = useAway();
  const { through } = away;
  const { up, rest, height, open } = useKeyboardRoom();
  const foot = insets.bottom + space[4];
  const { dark, darken } = useDark(height);
  const panel = usePanel(up, darken);
  const keyboardComes = useKeyboardComes(step, typed, up) && !away.words;

  const lifted = Math.max(foot, rest > 0 ? rest + OVER_KEYBOARD : 0);
  const free: HouseFrame | null =
    panel.height === null
      ? null
      : {
          // A chapter's flag flies under Frapp's name, not behind it.
          top: insets.top + (brand && view?.letters ? BAR : 0),
          right: 0,
          bottom: Math.round(panel.height + lifted),
          left: 0,
          corners: CORNER,
          menu: !!menu,
        };
  const { arrived, hurry, drawn } = useHouse(
    view && {
      ...view,
      place: through ? "through" : view.place,
      // Only what is being typed is looked at up close.
      look: up ? view.look : null,
    },
    free,
    keyboardComes,
  );
  // The drawing's own dark takes over from this one no more suddenly than that.
  useLayoutEffect(() => (drawn ? undefined : darken), [drawn, darken]);
  const shown = !away.words && (view?.place !== "room" || arrived);
  // Its content is its words: a house with none yet is still loading.
  useHoldContent(!shown || Children.toArray(children).length === 0);
  useEffect(() => {
    if (arrived) through?.();
  }, [arrived, through]);

  // The second half of a double tap was meant for the step before this one.
  const takesTapsAt = useRef(0);
  useLayoutEffect(() => {
    takesTapsAt.current = Date.now() + timing.stepTakesTaps;
  }, [step, shown]);

  useEffect(() => {
    if (shown && screenReader)
      AccessibilityInfo.announceForAccessibility(label);
  }, [shown, screenReader, label]);

  useEffect(() => {
    if (away.words) Keyboard.dismiss();
  }, [away.words]);
  // A field that is taken away while it is typed in leaves Android's keyboard
  // up, with nothing to type in: React Native means to let go of it as it goes,
  // and no longer knows it for a field by then. This runs before that.
  useLayoutEffect(() => () => Keyboard.dismiss(), []);

  useAndroidBack(back ?? undefined);

  const rise = useAnimatedStyle(() => ({
    paddingBottom: Math.max(
      foot,
      height.get() > 0 ? height.get() + OVER_KEYBOARD : 0,
    ),
  }));
  const fade = useAnimatedStyle(() => ({
    opacity: withTiming(shown ? opacity.shown : opacity.hidden, {
      duration: reduceMotion ? 0 : motion.standard.duration,
    }),
  }));
  const typing = useMemo(
    () => ({ open, up, typed, takes: panel.takes }),
    [open, up, typed, panel.takes],
  );

  return (
    <OnHouseProvider value>
      <View
        style={styles.fill}
        accessibilityLabel={label}
        onStartShouldSetResponderCapture={() =>
          Date.now() < takesTapsAt.current
        }
      >
        <Pressable
          accessible={false}
          style={StyleSheet.absoluteFill}
          onPress={() => (up ? Keyboard.dismiss() : hurry())}
        />
        <Animated.View
          pointerEvents="box-none"
          style={[styles.fill, { paddingTop: insets.top }, rise]}
        >
          <Animated.View
            style={[styles.bar, fade]}
            pointerEvents={shown ? "box-none" : "none"}
          >
            {back ? (
              <IconButton
                symbol="back"
                surface="glass"
                label={START_WORDS.back}
                onPress={back}
              />
            ) : null}
            {brand ? (
              <View style={styles.brand} pointerEvents="none">
                <FrappLockup />
              </View>
            ) : null}
            {menu ? (
              <View style={styles.menu}>
                {/* On glass, as Back is: the moon can be right behind it. */}
                <MoreMenu
                  surface="glass"
                  label={START_WORDS.menu}
                  entries={menu}
                />
              </View>
            ) : null}
          </Animated.View>
          <View style={styles.above} pointerEvents="box-none">
            {shown ? above : null}
          </View>
          <Animated.View
            style={[styles.panel, fade]}
            onLayout={panel.onLayout}
            pointerEvents={shown ? "box-none" : "none"}
            accessibilityElementsHidden={!shown}
            importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
          >
            <Shade dark={dark} held={!drawn} />
            <ScrollView
              style={styles.words}
              contentContainerStyle={styles.wordsInside}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              alwaysBounceVertical={false}
              overScrollMode="never"
            >
              <TypingContext.Provider value={typing}>
                {children}
              </TypingContext.Provider>
            </ScrollView>
          </Animated.View>
        </Animated.View>
      </View>
    </OnHouseProvider>
  );
}

/** All of the dark at once, until what moved has been still for a while. */
function darkForAWhile(): number {
  "worklet";
  return withSequence(
    withTiming(opacity.shown, { duration: 0 }),
    withDelay(
      timing.startShadeHolds,
      withTiming(opacity.hidden, { duration: motion.standard.duration }),
    ),
  );
}

/** How much of the words' own dark there is: all of it while the keyboard moves them, or a new step does (`darken`). */
function useDark(keyboard: SharedValue<number>) {
  const dark = useSharedValue<number>(opacity.hidden);
  useAnimatedReaction(
    () => keyboard.get(),
    (now, before) => {
      if (before !== null && now !== before) dark.set(darkForAWhile());
    },
  );
  const darken = useCallback(() => dark.set(darkForAWhile()), [dark]);
  return { dark, darken };
}

/**
 * Whether a step's own keyboard is still on its way. Once it has been up, a
 * step that is left without it has none to wait for, and a phone with a
 * keyboard of its own never says one is coming.
 */
function useKeyboardComes(step: string, typed: boolean, up: boolean): boolean {
  const [met, setMet] = useState<string | null>(null);
  const meets = typed ? (up ? step : met) : null;
  if (meets !== met) setMet(meets);
  const comes = typed && meets !== step;
  useEffect(() => {
    if (!comes) return;
    const timer = setTimeout(() => setMet(step), timing.keyboardComes);
    return () => clearTimeout(timer);
  }, [comes, step]);
  return comes;
}

/**
 * How tall the panel is, or is about to be. It is measured at rest: while the
 * keyboard moves, it is what was measured less (or more) what steps aside, so
 * the house hears where to go once, at the start, and not on every frame. That
 * stands until what steps aside has moved and come to rest, however long a
 * busy phone takes to begin. A step that is taller than the last one `grew`,
 * and so has the first one on a screen: the house is where the last screen
 * left it.
 */
function usePanel(up: boolean, grew: () => void) {
  const [asides, setAsides] = useState<Readonly<Record<string, number>>>({});
  const [rested, setRested] = useState<{ height: number; up: boolean } | null>(
    null,
  );
  const aside = Object.values(asides).reduce((sum, one) => sum + one, 0);
  const measured = useRef(0);
  /** How tall it rests with everything in it, the keyboard down. */
  const whole = useRef(0);
  /** While the keyboard moves the panel: whether it has moved yet. */
  const moving = useRef<{ moved: boolean } | null>(null);
  const was = useRef(up);
  const stepsAside = useRef(0);
  const rests = useRef<ReturnType<typeof setTimeout>>(undefined);

  const rest = useCallback((height: number) => {
    const isUp = was.current;
    // A phone can lay it out again, for a moment or for good, as if nothing had
    // stepped aside: that isn't where the words are.
    const isGhost = isUp && stepsAside.current > 0 && height === whole.current;
    const next = {
      height: isGhost ? height - stepsAside.current : height,
      up: isUp,
    };
    if (!isUp) whole.current = height;
    setRested((last) =>
      last && last.height === next.height && last.up === next.up ? last : next,
    );
  }, []);
  const restSoon = useCallback(() => {
    clearTimeout(rests.current);
    rests.current = setTimeout(() => {
      if (!moving.current?.moved && stepsAside.current > 0) return;
      moving.current = null;
      rest(measured.current);
    }, timing.keyboardRests);
  }, [rest]);
  useEffect(() => () => clearTimeout(rests.current), []);
  useLayoutEffect(() => {
    stepsAside.current = aside;
  }, [aside]);
  useLayoutEffect(() => {
    if (was.current === up) return;
    was.current = up;
    moving.current = { moved: false };
    restSoon();
  }, [up, restSoon]);

  const onLayout = useCallback(
    ({ nativeEvent }: LayoutChangeEvent) => {
      const height = Math.round(nativeEvent.layout.height);
      if (height > measured.current) grew();
      measured.current = height;
      if (moving.current) {
        moving.current.moved = true;
        return restSoon();
      }
      rest(height);
    },
    [grew, rest, restSoon],
  );
  const takes = useCallback((id: string, height: number) => {
    setAsides((last) => ({ ...last, [id]: height }));
  }, []);

  const height =
    rested === null
      ? null
      : rested.up === up
        ? rested.height
        : rested.height + (up ? -aside : aside);
  return { height, onLayout, takes };
}

/**
 * Part of the panel that isn't needed to type: a title over a field that says
 * the same, a way out. It gives its room to the keyboard as that comes, and
 * has it back as the keyboard goes.
 */
export function Aside({ children }: { children: ReactNode }) {
  const typing = useContext(TypingContext);
  if (!typing) return <>{children}</>;
  return <SteppingAside {...typing}>{children}</SteppingAside>;
}

function SteppingAside({
  open,
  up,
  takes,
  children,
}: Pick<Typing, "open" | "up" | "takes"> & { children: ReactNode }) {
  const id = useId();
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    if (height !== null) takes(id, height + GAP);
    return () => takes(id, 0);
  }, [takes, id, height]);
  const style = useAnimatedStyle(() => {
    const away = open.get();
    // Not measured yet: all there, or not there at all.
    if (height === null && away === 0) return {};
    const left = (height ?? 0) * (1 - away);
    return {
      height: left,
      marginTop: -GAP * away,
      // Gone, and back, while there is still room for nearly all of it: any
      // later and its last line is seen cut through.
      opacity: Math.max(opacity.hidden, 1 - away * 5),
    };
  });
  return (
    <Animated.View
      style={[styles.steppingAside, style]}
      pointerEvents={up ? "none" : "box-none"}
      accessibilityElementsHidden={up}
      importantForAccessibility={up ? "no-hide-descendants" : "auto"}
    >
      <View
        style={styles.aside}
        onLayout={({ nativeEvent }) =>
          setHeight(Math.round(nativeEvent.layout.height))
        }
      >
        {children}
      </View>
    </Animated.View>
  );
}

/**
 * Fields that follow each other with the keyboard up: the last one stays, out
 * of sight, until the next has taken the keyboard from it, so the keyboard
 * never goes down between two steps. The next one takes it with `autoFocus`,
 * and says when it has: on a phone that has stalled, no wait is long enough.
 * A step with nothing to type in puts it away, while the field is still there
 * to let go of it.
 */
export function FieldRelay({
  at,
  children,
}: {
  at: string;
  children: (at: string) => ReactNode;
}) {
  const typed = useContext(TypingContext)?.typed ?? false;
  const [{ now, last }, setRunning] = useState({
    now: at,
    last: null as string | null,
  });
  if (at !== now) setRunning({ now: at, last: now });
  const letGo = useCallback(
    () => setRunning((running) => ({ ...running, last: null })),
    [],
  );
  useEffect(() => {
    if (last === null || typed) return;
    const timer = setTimeout(letGo, timing.fieldRelay);
    return () => clearTimeout(timer);
  }, [last, typed, letGo]);
  useEffect(() => {
    if (!typed) Keyboard.dismiss();
  }, [at, typed]);
  return [last, at]
    .filter((step) => step !== null)
    .map((step) => (
      <View
        key={step}
        // Android would draw it without this view, then put the field in it as
        // it leaves, and a field that is moved loses the keyboard.
        collapsable={false}
        style={step === at ? styles.aside : styles.leaving}
        // Never "none" for the one on its way out: iOS takes the keyboard from
        // a field the moment nothing can touch it, before the next one has it.
        // It has no height and can't be seen, so no touch lands in it anyway.
        pointerEvents="box-none"
        onFocus={step === at && last !== null ? letGo : undefined}
        accessibilityElementsHidden={step !== at}
        importantForAccessibility={step === at ? "auto" : "no-hide-descendants"}
      >
        {children(step)}
      </View>
    ));
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bar: {
    minHeight: BAR,
    paddingTop: space[2],
    paddingHorizontal: space[3],
    flexDirection: "row",
    alignItems: "center",
  },
  brand: { ...StyleSheet.absoluteFill, top: space[2], alignItems: "center" },
  menu: { marginLeft: "auto" },
  above: {
    // Over the dark that comes with the words under it.
    zIndex: layer.sticky,
    flex: 1,
    alignSelf: "center",
    width: "100%",
    maxWidth: size.startWords,
    justifyContent: "flex-end",
    paddingHorizontal: space[4],
  },
  panel: {
    flexShrink: 1,
    alignSelf: "center",
    width: "100%",
    maxWidth: size.startWords,
  },
  words: { flexGrow: 0 },
  wordsInside: {
    gap: GAP,
    paddingTop: space[2],
    paddingHorizontal: space[4],
  },
  // React Native lays a child out inside its parent's height, unless the parent
  // scrolls: what is in here would be measured as short as it is on its way
  // out, and never come back.
  steppingAside: { overflow: "scroll" },
  aside: { gap: GAP, flexShrink: 0 },
  leaving: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 0,
    overflow: "hidden",
    opacity: opacity.hidden,
  },
});
