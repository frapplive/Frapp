import { FILLED, FILLED_VARIANTS, FILLED_WHEN } from "../field-control/filled";
import { look } from "../look/look";

export const numberFieldLook = look({
  name: "number-field",
  variants: {
    // In a dense row.
    size: ["chip"],
    off: ["disabled"],
    ...FILLED_VARIANTS,
  },
  parts: {
    frame: { base: { flexDirection: "row", alignItems: "center", gap: 2 } },
    box: {
      base: {
        ...FILLED,
        width: "numberField",
        height: "controlSmall",
        paddingVertical: 0,
        paddingLeft: 2.5,
        paddingRight: 2.5,
        borderRadius: "field",
        typed: "label",
        textAlign: "right",
        color: "text",
      },
      when: {
        ...FILLED_WHEN,
        size: { chip: { height: "chip", typed: "meta" } },
        off: { disabled: { opacity: "disabled" } },
      },
    },
    unit: { base: { text: "label", color: "textMuted" } },
  },
});
export type NumberFieldLook = typeof numberFieldLook;
