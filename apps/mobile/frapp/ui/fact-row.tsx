import {
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
} from "react-native";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { color } from "@repo/theme/phone";
import { Fact } from "@repo/ui/phone/fact";
import { AboutMark } from "@repo/ui/phone/word-mark";
import { HoverWord } from "@repo/ui/phone/hover-word";
import { pressTag } from "@repo/ui/phone/press-name";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * A fact (`@repo/ui`'s `fact`) and what its press does, on your Profile or a
 * member's page. A press, where there is one, opens what the
 * fact is about: a number's Call and Text, your own birthday's field, the
 * points behind a total. Nothing on it says "edit", and only a page of more
 * draws a chevron (`opens`).
 */
export function FactRow({
  label,
  value,
  mark,
  word,
  opens = false,
  link = false,
  hint,
  track,
  onPress,
}: {
  label: string;
  /** `null` reads Add: one of your chapter's own fields you haven't filled in. */
  value: string | null;
  /** A symbol after the value and the word its tap shows. */
  mark?: { symbol: "lock" | "hidden"; word: string };
  /** What a tap on the value adds, on a fact with no press: "3rd of 47". */
  word?: string | null;
  /** A press goes to a page of its own. */
  opens?: boolean;
  /** Underlined, as a number or an email is. */
  link?: boolean;
  /** What a press does, for a screen reader. */
  hint?: string;
  track?: string;
  onPress?: (event: GestureResponderEvent) => void;
}) {
  const said = value ?? WORDS.add;
  const fact = (
    <Fact
      label={label}
      value={said}
      is={value === null ? "missing" : link ? "link" : "known"}
      selectable={!onPress && !word}
      mark={mark ? <AboutMark word={mark.word} mark={mark.symbol} /> : null}
      end={
        opens ? (
          <Symbol name="open" size="small" tint={color.textFaint} />
        ) : null
      }
      around={
        word && !onPress
          ? (drawn) => <HoverWord word={word}>{drawn}</HoverWord>
          : undefined
      }
    />
  );
  if (!onPress) return fact;
  return (
    <Pressable
      {...pressTag(track ?? "Fact")}
      accessibilityRole="button"
      accessibilityLabel={[label, said, word].filter(Boolean).join(", ")}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {fact}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { backgroundColor: color.fillActive },
});
