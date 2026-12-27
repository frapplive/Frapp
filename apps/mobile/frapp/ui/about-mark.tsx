import { StyleSheet } from "react-native";
import { color, radius, size } from "@repo/theme/phone";
import { HoverWord } from "./hover-word";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";

/**
 * A fact about a setting as a small symbol beside it, its words on a tap
 * (#7899 row 18; Paul, 12-14: "Maybe it's an icon, that you hover over and
 * you see something"), in place of a caption sentence under the row: web's
 * `apps/web/frapp/ui/about-mark.tsx`. `about` is an i in a circle, `lock`
 * a setting the viewer can't change right now, and `web` a tool that runs
 * on the web only.
 *
 * It is a button, as `StatusSymbol` is, so a screen reader reads the words
 * as its name and nobody has to tap to learn them.
 */
const GLYPH: Readonly<Record<"about" | "lock" | "hidden" | "web", SymbolName>> =
  {
    about: "details",
    lock: "lock",
    // Who else sees a value: a birthday only you see, a field only officers see (#7898).
    hidden: "hide",
    // A screen, where the tool runs.
    web: "web",
  };

export function AboutMark({
  word,
  mark = "about",
  beside = "value",
}: {
  word: string;
  mark?: keyof typeof GLYPH;
  /** What it stands beside: a page's own name wants a larger one. */
  beside?: "value" | "title";
}) {
  const large = beside === "title";
  return (
    // The about mark's i opens help a person asked for, so its words may be
    // a sentence; every other mark names its fact (frapp-ui.md § HoverWord).
    <HoverWord word={word} verbatim={mark === "about"} style={styles.button}>
      <Symbol
        name={GLYPH[mark]}
        size={large ? "regular" : "small"}
        tint={large ? color.textMuted : color.textFaint}
      />
    </HoverWord>
  );
}

const styles = StyleSheet.create({
  button: {
    width: size.statusButton,
    height: size.statusButton,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
