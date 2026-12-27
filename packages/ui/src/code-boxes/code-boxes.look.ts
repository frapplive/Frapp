import { FILLED, FILLED_WHEN } from "../field-control/filled";
import { look } from "../look/look";

export const codeBoxesLook = look({
  name: "code-boxes",
  variants: {
    on: ["house"],
    /** What its edge says (`edgeOf`). */
    edge: ["next", "nextOnHouse", "in", "wrong", "wrongOnHouse"],
  },
  parts: {
    row: { base: { flexDirection: "row", gap: 2 } },
    box: {
      base: {
        ...FILLED,
        flex: 1,
        height: "codeBox",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "control",
      },
      when: {
        on: FILLED_WHEN.on,
        edge: {
          next: FILLED_WHEN.focus.typing,
          nextOnHouse: { borderColor: "text" },
          // Frapp speaks there, before it knows the chapter.
          in: { borderColor: "houseGold" },
          wrong: FILLED_WHEN.wrong.page,
          wrongOnHouse: FILLED_WHEN.wrong.house,
        },
      },
    },
    digit: {
      base: { text: "displaySmall", textWeight: "semibold", color: "text" },
    },
  },
});
export type CodeBoxesLook = typeof codeBoxesLook;
