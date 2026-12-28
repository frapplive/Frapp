import { look } from "../look/look";

/** One thing someone could ask Frapp right now, on the page itself. */
export const askSuggestionLook = look({
  name: "ask-suggestion",
  variants: { hover: ["fill"], press: ["fill"] },
  parts: {
    frame: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 3.5,
        minHeight: 12,
        paddingVertical: 2.5,
        paddingLeft: 2,
        paddingRight: 2,
        borderRadius: "tile",
      },
      when: {
        hover: { fill: { backgroundColor: "fillHover" } },
        press: { fill: { backgroundColor: "fillActive" } },
      },
    },
    symbol: { base: { color: "houseGold" } },
    words: { base: { flex: 1, text: "bodyLarge", color: "text" } },
  },
});
export type AskSuggestionLook = typeof askSuggestionLook;
