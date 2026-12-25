import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
} from "react-native-reanimated";
import { useKeyboardRoom } from "@/lib/keyboard";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import { BAR_TALL, useFloatingBarBottom } from "./bar-foot";
import { type BarMain, MainButton } from "./bar-main";
import {
  type BarFact,
  type BarLine,
  type BarOption,
  type BarSearch,
  Fact,
  Line,
  Option,
  Round,
  Search,
  type SearchUse,
} from "./bar-middle";
import { BAR_EDGE, swapIn, useFade, useMove } from "./bar-move";
import { BAR_WORD_MAX_SCALE } from "./bar-words";
import { Glass } from "./glass";
import { useScreenTaken } from "./layer";
import { pressTag } from "./press-name";
import { Symbol, type SymbolName } from "./symbol";
import { UnreadCount } from "./unread-marks";
import { PHONE_WORDS } from "./words";

/** How far below the edge the bar waits, so none of its shadow shows. */
const BAR_SHADOW = space[10];

/**
 * A place's share of the row: some room of its own, and more for a longer
 * word, so "Notifications" is whole on the narrowest phone.
 */
const placeShare = ({ label }: BarPlace) => 12 + label.length;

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

/** The way out of an opened page, or of changing something. */
export type BarLeave = {
  kind: "back" | "cancel";
  /** What a screen reader hears: "Back to Calendar", "Cancel". */
  label: string;
  /** Its recorded name (`press-name.ts`). */
  track: string;
  onPress: () => void;
};

type BarProps<Key extends string> = {
  /** The line that opens the bar. Without one, Back stands there in words. */
  line: BarLine | null;
  main: BarMain | null;
  places?: readonly BarPlace<Key>[];
  /** The place the screen in front is. */
  current?: Key | null;
  onPlace?: (key: Key) => void;
  /** A finger has landed on a place (`Row`'s `onPressIn`). */
  onPlacePressIn?: (key: Key) => void;
  /**
   * One row: the place someone is in, the line, and the button as its symbol.
   * A list being read down folds it, and anything the other way opens it.
   */
  folded?: boolean;
  onUnfold?: () => void;
  /** An opened page is in front: one row, with this first and no places. */
  leave?: BarLeave | null;
  /** In the line's place, the first of these a page has. */
  holds?: ReactNode;
  search?: BarSearch | null;
  fact?: BarFact | null;
  options?: readonly BarOption[];
  /** The screen in front: another one starts its own search. */
  screen?: string;
  /** A screen without it is in front: it waits below the screen's edge. */
  away?: boolean;
};

/**
 * The one bar at the bottom of the phone (#9140), one piece of glass that
 * takes the shape of where someone is:
 *
 * - On a tab: the line to ask or find anything, the screen's own button, and
 *   the places under them.
 * - On a page opened from there: Back, the line or the page's own search, and
 *   its button.
 * - Answering something: Back, the quiet choices, and the main one. A fact
 *   about the answer ("38 of 50 here") has the choices' words' room.
 * - Changing something: Cancel and Save. Beside a fact Cancel is an X.
 *
 * The button takes the chapter's colour, the only thing in the bar that
 * does, so where someone is is marked by the grey lens and white words.
 *
 * On an opened page it rides on the keyboard, so Save and Back are never
 * under it; on a tab the keyboard is only ever the panel's.
 *
 * It is one height at any text size: its words stop growing at 1.3x, as
 * iOS's own tab bar keeps its words one size.
 */
export function Bar<Key extends string>({
  line,
  main,
  places = [],
  current = null,
  onPlace,
  onPlacePressIn,
  folded = false,
  onUnfold,
  leave = null,
  holds,
  search = null,
  fact = null,
  options = [],
  screen,
  away = false,
}: BarProps<Key>) {
  const bottom = useFloatingBarBottom();
  const page = leave !== null;
  const one = folded || page;
  const middle = holds
    ? "holds"
    : search
      ? "search"
      : fact
        ? "fact"
        : options.length > 0
          ? "options"
          : leave && (leave.kind === "cancel" || line === null)
            ? "leave"
            : "line";
  // The way out in words stands where the line does, so nothing leads it.
  const led = one && middle !== "leave";
  const row = useMove(one ? 1 : 0);
  const leads = useMove(led ? 1 : 0);
  const gone = useMove(away ? 1 : 0);
  const leadShows = useFade(led ? 1 : 0);
  const placesShow = useFade(one ? 0 : 1);
  const lift = useKeyboardLift(page && !away, screen);
  const [width, setWidth] = useState(0);
  const [use, setUse] = useState<SearchUse>(null);
  const [factNeeds, setFactNeeds] = useState(0);
  // While someone types a search it has the bar. What it found may still be
  // what the button is for (Copy emails), so then its symbol is back.
  const hidden = use === "typing" || (use === "held" && !main?.symbol);
  const taken = led ? 2 : 1;
  const beside =
    width -
    BAR_EDGE * 2 -
    factNeeds -
    (options.length + taken) * BAR_EDGE -
    (options.length + taken - 1) * size.barControl;
  const here = places.find((place) => place.key === current);

  const dock = useAnimatedStyle(() => ({
    height: BAR_TALL - size.barPlaces * row.get(),
    transform: [
      {
        translateY: (BAR_TALL + bottom + BAR_SHADOW) * gone.get() - lift.get(),
      },
    ],
  }));
  const placed = useDerivedValue(() => 1 - row.get());
  const unled = useDerivedValue(() => 1 - leads.get());
  const top = useAnimatedStyle(() => ({
    bottom: size.barPlaces * placed.get(),
  }));
  const lead = useAnimatedStyle(() => ({
    width: size.barControl * leads.get(),
    // Gone, it takes its gap with it, so the line starts at the bar's edge.
    marginRight: -BAR_EDGE * unled.get(),
    opacity: leadShows.get(),
  }));
  const under = useAnimatedStyle(() => ({
    opacity: placesShow.get(),
    transform: [{ translateY: space[6] * row.get() }],
  }));

  return (
    <View
      pointerEvents={away ? "none" : "box-none"}
      accessibilityElementsHidden={away}
      importantForAccessibility={away ? "no-hide-descendants" : "auto"}
      style={[styles.dock, { bottom }]}
    >
      <Animated.View
        style={[styles.bar, dock]}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        testID="bar"
      >
        <Glass style={styles.glass} />
        <Animated.View style={[styles.row, top]}>
          <Animated.View
            style={[styles.lead, lead]}
            accessibilityElementsHidden={!led}
            importantForAccessibility={led ? "auto" : "no-hide-descendants"}
            pointerEvents={led ? "auto" : "none"}
          >
            {leave ? (
              led ? (
                <Round
                  symbol={leave.kind === "back" ? "back" : "close"}
                  label={leave.label}
                  track={leave.track}
                  onPress={leave.onPress}
                />
              ) : null
            ) : here ? (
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
          <Animated.View
            // What someone types in one screen's search isn't the next one's.
            key={middle === "search" ? `search ${screen}` : middle}
            entering={swapIn}
            style={styles.middle}
          >
            {middle === "holds" ? (
              holds
            ) : search ? (
              <Search search={search} away={away} onUse={setUse} />
            ) : middle === "leave" && leave ? (
              <Option
                option={{
                  label: leave.label,
                  track: leave.track,
                  onPress: leave.onPress,
                }}
              />
            ) : middle === "line" ? (
              line && <Line line={line} />
            ) : (
              <>
                {fact ? <Fact fact={fact} onNeeds={setFactNeeds} /> : null}
                {options.map((option) => (
                  <Option
                    key={option.track ?? option.label}
                    option={option}
                    alone={fact !== null}
                  />
                ))}
              </>
            )}
          </Animated.View>
          <MainButton
            main={hidden ? null : main}
            fold={(folded && !page) || use === "held"}
            most={width * MAIN_SHARE}
            room={middle === "fact" && width > 0 ? beside : undefined}
          />
        </Animated.View>
        <Animated.View
          style={[styles.places, under]}
          accessibilityRole="tablist"
          accessibilityElementsHidden={one}
          importantForAccessibility={one ? "no-hide-descendants" : "auto"}
          pointerEvents={one ? "none" : "auto"}
        >
          <Lens
            at={places.findIndex((place) => place.key === current)}
            shares={places.map(placeShare)}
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
                onPress={() => onPlace?.(place.key)}
                onPressIn={() => onPlacePressIn?.(place.key)}
                style={({ pressed }) => [
                  styles.place,
                  { flexGrow: placeShare(place) },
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

/**
 * How far the bar has risen for the keyboard, frame by frame: to a step over
 * it. A sheet, a dialog or the bar's own panel brings its own keyboard, which
 * the bar under it has nothing to do with. Another screen in front has left
 * those behind, so a keyboard still up is that screen's: a form opened from
 * the panel takes it over without its going down.
 */
function useKeyboardLift(rides: boolean, screen: string | undefined) {
  const { up, height } = useKeyboardRoom();
  const taken = useScreenTaken();
  const bottom = useFloatingBarBottom();
  const [own, setOwn] = useState(false);
  const [wasUp, setWasUp] = useState(false);
  if (up !== wasUp) {
    setWasUp(up);
    if (up) setOwn(!taken());
  }
  const [over, setOver] = useState(screen);
  if (screen !== over) {
    setOver(screen);
    if (up) setOwn(true);
  }
  const on = rides && own;
  return useDerivedValue(() =>
    on ? Math.max(0, height.get() + space[2] - bottom) : 0,
  );
}

/** The grey lens under the place someone is in. It slides from one to the next. */
function Lens({
  at,
  shares,
  width,
}: {
  at: number;
  shares: readonly number[];
  width: number;
}) {
  const all = shares.reduce((sum, share) => sum + share, 0);
  const each = all > 0 ? (width - space[1] * 2) / all : 0;
  const before = shares.slice(0, Math.max(at, 0));
  const x = useMove(before.reduce((sum, share) => sum + share, 0) * each);
  const wide = useMove((shares[at] ?? 0) * each, false);
  const slide = useAnimatedStyle(() => ({
    width: wide.get(),
    transform: [{ translateX: x.get() }],
  }));
  if (at < 0 || each <= 0) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.lens, slide]}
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
  lead: { height: size.barControl, overflow: "hidden" },
  middle: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: BAR_EDGE,
  },
  here: {
    width: size.barControl,
    height: size.barControl,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.fillControl,
  },
  pressed: { opacity: opacity.pressed },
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
    flexBasis: 0,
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
