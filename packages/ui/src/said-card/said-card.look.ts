import { look } from "../look/look";

/** Someone's own words on the surface a group of rows has. */
export const saidCardLook = look({
  name: "said-card",
  variants: {
    /** It holds more than words. */
    holds: ["more"],
    by: ["touch"],
  },
  parts: {
    frame: {
      base: {
        gap: 1,
        paddingVertical: 3,
        paddingLeft: "controlInset",
        paddingRight: "controlInset",
        borderWidth: "line",
        borderColor: "line",
        borderRadius: "group",
        backgroundColor: "raised",
      },
      when: {
        holds: { more: { gap: 2 } },
        by: {
          touch: {
            gap: 1,
            paddingLeft: 3,
            paddingRight: 3,
            borderRadius: "pane",
            backgroundColor: "pane",
          },
        },
      },
    },
    title: { base: { text: "body", textWeight: "semibold", color: "text" } },
    quote: { base: { text: "label", color: "text" } },
    line: { base: { text: "meta", color: "textMuted" } },
  },
});
export type SaidCardLook = typeof saidCardLook;
