import { StyleSheet, Text } from "react-native";
import { color, size, space, text } from "@repo/theme/phone";
import { HoverWord } from "./hover-word";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";

/**
 * A fact drawn as a symbol, its word on a tap (#7897), web's
 * `ui/fact-symbol.tsx`: what is so about a thing and can't be changed here
 * (required, how it repeats, its points), in quiet ink with no border or
 * chevron, so it never reads as something to change. `label` is the few
 * characters drawn beside it when the symbol alone can't say it (the
 * points' number). A screen reader reads the word.
 */
export function FactSymbol({
  icon,
  word,
  label,
  tone = "quiet",
}: {
  icon: SymbolName;
  word: string;
  label?: string;
  /** Gold is Frapp speaking (a suggestion it is building). */
  tone?: "quiet" | "gold";
}) {
  const ink = tone === "gold" ? color.houseGold : color.textMuted;
  return (
    <HoverWord word={word} style={[styles.fact, !label && styles.square]}>
      <Symbol name={icon} tint={ink} />
      {label ? (
        <Text style={[styles.label, { color: ink }]}>{label}</Text>
      ) : null}
    </HoverWord>
  );
}

const styles = StyleSheet.create({
  fact: {
    minHeight: size.statusButton,
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    paddingHorizontal: space[1],
  },
  square: {
    width: size.statusButton,
    justifyContent: "center",
    paddingHorizontal: 0,
  },
  label: text("label"),
});
