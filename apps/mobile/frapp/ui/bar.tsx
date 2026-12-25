import { type ReactNode, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import {
  color,
  curve,
  motion,
  opacity,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { commitHaptic } from "@/lib/haptics";
import { BAR_TALL, useFloatingBarBottom } from "./bar-foot";
import { Glass } from "./glass";
import { useHoverWord } from "./hover-word";
import { pressState, pressTag } from "./press-name";
import { useAccent, useUi } from "./provider";
import { Symbol, type SymbolName } from "./symbol";
import { UnreadCount } from "./unread-marks";
import { PHONE_WORDS } from "./words";

/** How far the bar's words grow with the phone's text size: it is one height. */
export const BAR_WORD_MAX_SCALE = 1.3;

/** How far below the edge the bar waits, so none of its shadow shows. */
const BAR_SHADOW = space[10];

/** The most of the bar the screen's own button takes, whatever it says. */
const MAIN_SHARE = 0.62;

/** One of the bar's places: a tab. */
export type BarPlace<Key extends string = string> = {
  key: Key;
  label: string;
  symbol: SymbolName;
  /** Drawn in the symbol's place: Profile shows the member's own face. */
  glyph?: ReactNode;
  /**
   * The count it wears on its symbol's corner (#8300), drawn only above 0,
   * and what a screen reader says for it after the place's name ("3 pings").
   */
  count?: { value: number; spoken: string };
};

/** The one thing most visits to a screen come to do. */
export type BarMain = {
  label: string;
  symbol: SymbolName;
  onPress: () => void;
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
  /** Why it can't be done yet; the button is greyed and a press says so. */
  unmet?: string | null;
};

type BarProps<Key extends string> = {
  /** The line that opens the bar. */
  line: {
    /**
     * Its words, the longest first: the first that fit are drawn, and the
     * last whatever the room. End in `null` where the symbol says it alone.
     */
    words: readonly ReactNode[];
    /** What someone typed and left there, drawn in the words' place. */
    typed?: string;
    symbol?: SymbolName;
    /** What a screen reader hears. */
    label: string;
    onPress: () => void;
    /** A finger has landed on it (`Row`'s `onPressIn`). */
    onPressIn?: () => void;
  };
  main: BarMain | null;
  places: readonly BarPlace<Key>[];
  /** The place the screen in front is. */
  current: Key | null;
  onPlace: (key: Key) => void;
  /** A finger has landed on a place (`Row`'s `onPressIn`). */
  onPlacePressIn?: (key: Key) => void;
  /**
   * One row: the place someone is in, the line, and the button as its symbol.
   * A list being read down folds it, and anything the other way opens it.
   */
  folded: boolean;
  onUnfold: () => void;
  /** A screen without it is in front: it waits below the screen's edge. */
  away?: boolean;
};

/**
 * The one bar at the bottom of the phone (#9140): one piece of glass that
 * holds the line to ask or find anything, the screen's own button, and the
 * places. The button takes the chapter's colour, the only thing in the bar
 * that does, so where someone is is marked by the grey lens and white words.
 *
 * It is one height at any text size: its words stop growing at 1.3x, as
 * iOS's own tab bar keeps its words one size.
 */
export function Bar<Key extends string>({
  line,
  main,
  places,
  current,
  onPlace,
  onPlacePressIn,
  folded,
  onUnfold,
  away = false,
}: BarProps<Key>) {
  const bottom = useFloatingBarBottom();
  const fold = useMove(folded ? 1 : 0);
  const gone = useMove(away ? 1 : 0);
  const [width, setWidth] = useState(0);
  const here = places.find((place) => place.key === current);

  const height = useAnimatedStyle(() => ({
    height: BAR_TALL - size.barPlaces * fold.get(),
    transform: [{ translateY: (BAR_TALL + bottom + BAR_SHADOW) * gone.get() }],
  }));
  const unfold = useDerivedValue(() => 1 - fold.get());
  const top = useAnimatedStyle(() => ({
    bottom: size.barPlaces * unfold.get(),
  }));
  const lead = useAnimatedStyle(() => ({
    width: size.barControl * fold.get(),
    // Gone, it takes its gap with it, so the line starts at the bar's edge.
    marginRight: -BAR_EDGE * unfold.get(),
    opacity: fold.get(),
  }));
  const under = useAnimatedStyle(() => ({
    opacity: unfold.get(),
    transform: [{ translateY: space[6] * fold.get() }],
  }));

  return (
    <View
      pointerEvents={away ? "none" : "box-none"}
      accessibilityElementsHidden={away}
      importantForAccessibility={away ? "no-hide-descendants" : "auto"}
      style={[styles.dock, { bottom }]}
    >
      <Animated.View
        style={[styles.bar, height]}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        testID="bar"
      >
        <Glass style={styles.glass} />
        <Animated.View style={[styles.row, top]}>
          <Animated.View
            style={[styles.lead, lead]}
            accessibilityElementsHidden={!folded}
            importantForAccessibility={folded ? "auto" : "no-hide-descendants"}
            pointerEvents={folded ? "auto" : "none"}
          >
            {here ? (
              <Pressable
                {...pressTag("Show places")}
                accessibilityRole="button"
                accessibilityLabel={PHONE_WORDS.showPlaces(here.label)}
                onPress={onUnfold}
                style={({ pressed }) => [
                  styles.here,
                  pressed && styles.pressed,
                ]}
              >
                <PlaceGlyph place={here} on />
              </Pressable>
            ) : null}
          </Animated.View>
          <Pressable
            {...pressTag("Bar line")}
            accessibilityRole="button"
            accessibilityLabel={line.label}
            accessibilityValue={line.typed ? { text: line.typed } : undefined}
            onPress={line.onPress}
            onPressIn={line.onPressIn}
            style={({ pressed }) => [styles.line, pressed && styles.pressed]}
          >
            {line.symbol ? (
              <Symbol name={line.symbol} tint={color.textMuted} />
            ) : null}
            {line.typed ? (
              <LineWords typed>{line.typed}</LineWords>
            ) : (
              <FitWords words={line.words} />
            )}
          </Pressable>
          {main ? (
            <MainButton
              key={main.label}
              main={main}
              fold={fold}
              most={width * MAIN_SHARE}
            />
          ) : null}
        </Animated.View>
        <Animated.View
          style={[styles.places, under]}
          accessibilityRole="tablist"
          accessibilityElementsHidden={folded}
          importantForAccessibility={folded ? "no-hide-descendants" : "auto"}
          pointerEvents={folded ? "none" : "auto"}
        >
          <Lens
            at={places.findIndex((place) => place.key === current)}
            of={places.length}
            width={width}
          />
          {places.map((place) => {
            const on = place.key === current;
            const count =
              place.count && place.count.value > 0 ? place.count : null;
            return (
              <Pressable
                key={place.key}
                accessibilityRole="tab"
                accessibilityLabel={
                  count ? `${place.label}, ${count.spoken}` : place.label
                }
                accessibilityState={{ selected: on }}
                {...pressTag(`${place.key} tab`)}
                onPress={() => onPlace(place.key)}
                onPressIn={() => onPlacePressIn?.(place.key)}
                style={({ pressed }) => [
                  styles.place,
                  pressed && !on && styles.placePressed,
                ]}
              >
                <PlaceGlyph place={place} on={on} />
                <Text
                  style={[styles.placeWord, on && styles.placeWordOn]}
                  numberOfLines={1}
                  maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
                >
                  {place.label}
                </Text>
              </Pressable>
            );
          })}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** A value that follows `to` on the overlay kit's curve; Reduce Motion cuts to it. */
function useMove(to: number): SharedValue<number> {
  const { reduceMotion } = useUi();
  const at = useSharedValue(to);
  useEffect(() => {
    at.set(
      reduceMotion
        ? to
        : withTiming(to, {
            duration: motion.context.duration,
            easing: Easing.bezier(...curve.settle),
            reduceMotion: ReduceMotion.Never,
          }),
    );
  }, [at, to, reduceMotion]);
  return at;
}

/** The grey lens under the place someone is in. It slides from one to the next. */
function Lens({ at, of, width }: { at: number; of: number; width: number }) {
  const slot = of > 0 ? (width - space[1] * 2) / of : 0;
  const x = useMove(Math.max(at, 0) * slot);
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }],
  }));
  if (at < 0 || slot <= 0) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.lens, { width: slot }, slide]}
      testID="bar-lens"
    />
  );
}

function PlaceGlyph({ place, on }: { place: BarPlace; on: boolean }) {
  return (
    // A box the size of the symbol (and of the Profile face), so the count's
    // place is measured from the symbol itself, never from the place's width
    // (Paul's iPhone, 2026-12-19: it read as the next tab's).
    <View style={styles.glyph}>
      {place.glyph ?? (
        <Symbol
          name={place.symbol}
          size="large"
          tint={on ? color.text : color.textMuted}
        />
      )}
      {place.count && place.count.value > 0 ? (
        <View style={styles.count}>
          <UnreadCount count={place.count.value} />
        </View>
      ) : null}
    </View>
  );
}

/** One line of the bar's words, at the size the whole bar stops growing at. */
function LineWords({
  typed = false,
  children,
}: {
  typed?: boolean;
  children: ReactNode;
}) {
  return (
    <Text
      style={[styles.lineWords, typed && styles.typed]}
      numberOfLines={1}
      maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
    >
      {children}
    </Text>
  );
}

/**
 * The first of `words` that fit on one line, so a name is never cut. Unseen
 * copies, free to be as wide as they like, say how much room each needs at
 * the member's text size.
 */
function FitWords({ words }: { words: readonly ReactNode[] }) {
  const [room, setRoom] = useState<number | null>(null);
  const [needs, setNeeds] = useState<Readonly<Record<number, number>>>({});
  const fitting = words.findIndex(
    (_, at) => room === null || (needs[at] ?? 0) <= room,
  );
  const shown = words[fitting < 0 ? words.length - 1 : fitting];
  return (
    <View
      style={styles.fit}
      onLayout={(event) => setRoom(event.nativeEvent.layout.width)}
    >
      {shown ? <LineWords>{shown}</LineWords> : null}
      <View
        style={styles.measure}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
      >
        {words.slice(0, -1).map((each, at) => (
          <View
            key={at}
            style={styles.measured}
            onLayout={({ nativeEvent }) =>
              setNeeds((before) => ({
                ...before,
                [at]: nativeEvent.layout.width,
              }))
            }
          >
            <LineWords>{each}</LineWords>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * The screen's own button, as wide as its words, down to its symbol alone
 * when the bar folds.
 */
function MainButton({
  main,
  fold,
  most,
}: {
  main: BarMain;
  fold: SharedValue<number>;
  /** The widest it gets. */
  most: number;
}) {
  const accent = useAccent();
  const { anchor, show: say, node: reason } = useHoverWord();
  const [words, setWords] = useState<number | null>(null);
  const natural =
    words === null
      ? null
      : Math.min(
          MAIN_LEAD + size.icon + space[2] + words + space[4],
          most > 0 ? most : Infinity,
        );
  const wide = useAnimatedStyle(() =>
    natural === null
      ? {}
      : { width: natural + (size.barControl - natural) * fold.get() },
  );
  const fade = useAnimatedStyle(() => ({ opacity: 1 - fold.get() }));
  const unmet = main.unmet ?? null;
  const held = unmet !== null;
  const ink = held ? color.textFaint : accent.onPrimary;
  return (
    <View ref={anchor} collapsable={false}>
      <Animated.View style={[styles.mainFrame, wide]}>
        <Pressable
          {...pressTag(main.track ?? main.label, pressState(held, false))}
          accessibilityRole="button"
          accessibilityLabel={main.label}
          accessibilityHint={unmet ?? undefined}
          accessibilityState={{ disabled: held }}
          onPress={() => {
            if (unmet !== null) {
              say(unmet);
              return;
            }
            commitHaptic();
            main.onPress();
          }}
          style={({ pressed }) => [
            styles.main,
            held
              ? styles.mainHeld
              : { backgroundColor: pressed ? accent.hover : accent.primary },
          ]}
        >
          <Symbol name={main.symbol} tint={ink} />
          <Animated.View style={[styles.mainWords, fade]}>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
              style={[styles.mainWord, { color: ink }]}
            >
              {main.label}
            </Text>
          </Animated.View>
        </Pressable>
        <View style={styles.measure} pointerEvents="none">
          <Text
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no"
            maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
            style={[styles.mainWord, styles.measured]}
            onLayout={(event) =>
              setWords(Math.ceil(event.nativeEvent.layout.width))
            }
          >
            {main.label}
          </Text>
        </View>
      </Animated.View>
      {reason}
    </View>
  );
}

/** Before the button's symbol: what centres it alone in a round button. */
const MAIN_LEAD = (size.barControl - size.icon) / 2;

/** Wider than any of the bar's words get, so they are measured unwrapped. */
const MEASURE_ROOM = 1000;

/** The bar's own margin round a control in its first row. */
const BAR_EDGE = (size.barRow - size.barControl) / 2;

const styles = StyleSheet.create({
  dock: {
    position: "absolute",
    left: size.screenInset,
    right: size.screenInset,
  },
  bar: { justifyContent: "flex-end" },
  glass: { ...StyleSheet.absoluteFill, borderRadius: radius.drop },
  row: {
    position: "absolute",
    left: 0,
    right: 0,
    height: size.barRow,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: BAR_EDGE,
    gap: BAR_EDGE,
  },
  lead: { height: size.barControl },
  here: {
    width: size.barControl,
    height: size.barControl,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.fillControl,
  },
  line: {
    flex: 1,
    height: size.barControl,
    borderRadius: radius.full,
    backgroundColor: color.barWell,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.controlInset,
  },
  lineWords: { ...text("label"), color: color.textMuted },
  typed: { flex: 1, color: color.text },
  pressed: { opacity: opacity.pressed },
  fit: { flex: 1, overflow: "hidden" },
  measure: {
    position: "absolute",
    left: 0,
    top: 0,
    width: MEASURE_ROOM,
    opacity: opacity.hidden,
  },
  measured: { alignSelf: "flex-start" },
  mainFrame: { height: size.barControl, overflow: "hidden" },
  main: {
    height: size.barControl,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingLeft: MAIN_LEAD,
    borderRadius: radius.full,
  },
  mainHeld: { backgroundColor: color.fillControl },
  mainWords: { flex: 1 },
  mainWord: { ...text("body", "semibold") },
  places: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: size.barPlaces,
    flexDirection: "row",
    paddingHorizontal: space[1],
    paddingBottom: space[2],
  },
  lens: {
    position: "absolute",
    left: space[1],
    top: 0,
    height: size.tab,
    borderRadius: radius.full,
    backgroundColor: color.held,
  },
  place: {
    flex: 1,
    height: size.tab,
    alignItems: "center",
    justifyContent: "center",
    gap: space[0.5],
    borderRadius: radius.full,
  },
  placePressed: { backgroundColor: color.fillHover },
  placeWord: { ...text("caption"), color: color.textMuted },
  placeWordOn: { color: color.text },
  glyph: {
    width: size.iconLarge,
    height: size.iconLarge,
    alignItems: "center",
    justifyContent: "center",
  },
  // On the symbol's top corner, ringed in the bar's own grey so it reads as
  // laid over the symbol rather than touching it (WhatsApp, Riot Mobile).
  count: {
    position: "absolute",
    top: -space[1.5],
    left: size.iconLarge - space[2.5],
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: color.float,
  },
});
