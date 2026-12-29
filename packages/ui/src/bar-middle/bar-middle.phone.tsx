import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  type GestureResponderEvent,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { CONTROL_WORDS } from "@repo/validation";
import {
  color,
  entryText,
  opacity,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { useAndroidBack } from "../android-back/android-back.phone";
import { FitWords, LineWords, Unseen } from "../bar/bar-words.phone";
import { entryPaint } from "../entry-paint/entry-paint.phone";
import { useHoverWord } from "../hover-word/hover-word.phone";
import { pressState, pressTag } from "../press-name/press-name.phone";
import { useAccent } from "../around/around.phone";
import { BAR_WORD_MAX_SCALE } from "../stands-on/stands-on.phone";
import { Symbol, type SymbolName } from "../symbol/symbol.phone";

/** The line that opens the bar to ask or find anything. */
export type BarLine = {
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

/** A screen's own search, in the line's place. What it finds is the screen. */
export type BarSearch = {
  value: string;
  onChange: (value: string) => void;
  /** What it searches: "Search 26 members". */
  placeholder: string;
  /** Someone is about to type: a search with something to read starts it. */
  onFocus?: () => void;
  /** A screen that is only a search opens with the keyboard up. */
  autoFocus?: boolean;
};

/** Whether someone is typing in a search, or left words in it. */
export type SearchUse = "typing" | "held" | null;

/** A fact beside the commit: "38 of 50 here", "Until 7:48 PM". */
export type BarFact = { title: string; meta?: string };

/**
 * Something else that can be answered beside the main button: Send back,
 * More time. It is drawn as its symbol where its words don't fit.
 */
export type BarOption = {
  label: string;
  symbol: SymbolName;
  onPress: (event: GestureResponderEvent) => void;
  track?: string;
  unmet?: string | null;
  pending?: boolean;
};

export function Line({ line }: { line: BarLine }) {
  return (
    <Pressable
      {...pressTag("Bar line")}
      accessibilityRole="button"
      accessibilityLabel={line.label}
      accessibilityValue={line.typed ? { text: line.typed } : undefined}
      onPress={line.onPress}
      onPressIn={line.onPressIn}
      style={({ pressed }) => [styles.well, pressed && styles.pressed]}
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
  );
}

/**
 * What a member types, held here as well as by the screen: the screen's word
 * comes back a moment later, and by then another letter may be in. Only a
 * value the screen came up with itself replaces what is in the field.
 */
function useTyped(value: string, onChange: (value: string) => void) {
  const [words, setWords] = useState(value);
  const [seen, setSeen] = useState(value);
  const [sent, setSent] = useState<readonly string[]>([]);
  if (value !== seen) {
    setSeen(value);
    const echo = sent.indexOf(value);
    if (echo >= 0) setSent(sent.slice(echo + 1));
    else {
      setSent([]);
      setWords(value);
    }
  }
  return [
    words,
    (next: string) => {
      setWords(next);
      setSent((before) => [...before, next]);
      onChange(next);
    },
  ] as const;
}

/**
 * The screen's search, typed in the bar itself, which rides on the keyboard.
 * While it is used it has the bar to itself, but for Cancel: its X empties
 * it and puts the keyboard away, as Android's back does.
 */
export function Search({
  search,
  away,
  onUse,
}: {
  search: BarSearch;
  /** The bar is out of sight, over a screen that has none. */
  away: boolean;
  onUse: (use: SearchUse) => void;
}) {
  const accent = useAccent();
  const field = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  const [words, type] = useTyped(search.value, search.onChange);
  const use = focused ? "typing" : words !== "" ? "held" : null;
  const busy = use !== null;
  const tell = useRef(onUse);
  useEffect(() => {
    tell.current = onUse;
  });
  useEffect(() => {
    tell.current(use);
    return () => tell.current(null);
  }, [use]);
  const shut = () => {
    if (words !== "") type("");
    putAway(field);
  };
  useAndroidBack(busy && !away ? shut : undefined);
  // What it found may open a screen without the bar: the keyboard goes with
  // it, and the words stay for the way back.
  useEffect(() => {
    if (away && focused) putAway(field);
  }, [away, focused]);
  return (
    <>
      <Pressable
        accessible={false}
        onPress={() => field.current?.focus()}
        style={styles.well}
      >
        {busy ? (
          <View
            pointerEvents="none"
            style={[styles.ring, { borderColor: accent.text }]}
          />
        ) : null}
        <Symbol name="search" tint={color.textMuted} />
        <View style={styles.entry}>
          {/* Its words are drawn, not the field's placeholder, which would
              be cut where the room is short. */}
          {words === "" ? (
            <View pointerEvents="none" style={styles.hint}>
              <FitWords
                words={[search.placeholder, CONTROL_WORDS.search]}
                tint={color.textFaint}
              />
            </View>
          ) : null}
          <TextInput
            ref={field}
            accessibilityLabel={search.placeholder}
            value={words}
            onChangeText={type}
            {...entryPaint(accent)}
            autoFocus={search.autoFocus}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
            onFocus={() => {
              setFocused(true);
              search.onFocus?.();
            }}
            onBlur={() => setFocused(false)}
            style={styles.input}
          />
        </View>
      </Pressable>
      {busy ? (
        <Round
          symbol="close"
          label={CONTROL_WORDS.clearSearch}
          onPress={shut}
        />
      ) : null}
    </>
  );
}

function putAway(field: RefObject<TextInput | null>) {
  field.current?.blur();
  Keyboard.dismiss();
}

export function Fact({
  fact,
  onNeeds,
}: {
  fact: BarFact;
  /** Told how wide it must be to say all of itself. */
  onNeeds: (width: number) => void;
}) {
  return (
    <View style={styles.fact} accessibilityLiveRegion="polite">
      <Text
        style={styles.factTitle}
        numberOfLines={1}
        maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
      >
        {fact.title}
      </Text>
      {fact.meta ? (
        <Text
          style={styles.factMeta}
          numberOfLines={1}
          maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
        >
          {fact.meta}
        </Text>
      ) : null}
      <Unseen>
        <View
          style={styles.factNeeds}
          onLayout={(event) =>
            onNeeds(Math.ceil(event.nativeEvent.layout.width))
          }
        >
          <Text
            style={styles.factTitle}
            maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
          >
            {fact.title}
          </Text>
          {fact.meta ? (
            <Text
              style={styles.factMeta}
              maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
            >
              {fact.meta}
            </Text>
          ) : null}
        </View>
      </Unseen>
    </View>
  );
}

/**
 * A quiet choice in the bar. `alone`, it is only its symbol: a fact has the
 * room its words would take.
 */
export function Option({
  option,
  alone = false,
}: {
  option: Omit<BarOption, "symbol"> & { symbol?: SymbolName };
  alone?: boolean;
}) {
  const { anchor, show: say, node: reason } = useHoverWord();
  const unmet = option.unmet ?? null;
  const pending = option.pending ?? false;
  const held = unmet !== null || pending;
  const ink = held ? color.textFaint : color.text;
  const mark = option.symbol ? (
    <Symbol name={option.symbol} tint={ink} />
  ) : null;
  return (
    <View
      ref={anchor}
      collapsable={false}
      style={alone ? undefined : styles.wide}
    >
      <Pressable
        {...pressTag(
          option.track ?? option.label,
          pressState(unmet !== null, pending),
        )}
        accessibilityRole="button"
        accessibilityLabel={option.label}
        accessibilityHint={unmet ?? undefined}
        accessibilityState={{ disabled: held, busy: pending }}
        onPress={(event) => {
          if (pending) return;
          if (unmet !== null) say(unmet);
          else option.onPress(event);
        }}
        style={({ pressed }) => [
          alone ? styles.round : styles.option,
          pressed && !held && styles.optionPressed,
        ]}
      >
        {alone ? (
          mark
        ) : (
          <FitWords
            words={mark ? [option.label, null] : [option.label]}
            tint={ink}
            centered
            instead={mark}
          />
        )}
      </Pressable>
      {unmet === null ? null : reason}
    </View>
  );
}

/** A round button that is only its symbol: Back, the X. */
export function Round({
  symbol,
  label,
  track = label,
  testID,
  busy = false,
  onPress,
}: {
  symbol: SymbolName;
  label: string;
  track?: string;
  testID?: string;
  /** What it did is still going: greyed in place, and a press does nothing. */
  busy?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      {...pressTag(track, pressState(false, busy))}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy }}
      onPress={busy ? undefined : onPress}
      style={({ pressed }) => [styles.round, pressed && styles.optionPressed]}
    >
      <Symbol name={symbol} tint={busy ? color.textMuted : color.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  well: {
    flex: 1,
    height: size.barControl,
    borderRadius: radius.full,
    backgroundColor: color.barWell,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.controlInset,
  },
  // In use, its edge says so, drawn over it so nothing in it moves.
  ring: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  pressed: { opacity: opacity.pressed },
  entry: { flex: 1, height: size.barControl, justifyContent: "center" },
  hint: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
    alignItems: "center",
  },
  // The size of the line it stands in for, so its words don't grow or shrink
  // from one screen to the next.
  input: { ...entryText("label"), color: color.text, padding: 0 },
  fact: { flex: 1, paddingLeft: space[2] },
  factNeeds: { alignSelf: "flex-start", paddingLeft: space[2] },
  factTitle: { ...text("body", "semibold"), color: color.text },
  factMeta: { ...text("meta"), color: color.textMuted },
  wide: { flex: 1, minWidth: size.barControl },
  option: {
    height: size.barControl,
    borderRadius: radius.full,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: space[3],
    backgroundColor: color.fillControl,
  },
  round: {
    width: size.barControl,
    height: size.barControl,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.fillControl,
  },
  optionPressed: { backgroundColor: color.fillActive },
});
