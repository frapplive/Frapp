import { look } from "../look/look";

export const toastLook = look({
  name: "toast",
  // It has a Dismiss, a round control with its own room round its symbol.
  variants: { closes: ["yes"] },
  parts: {
    box: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        // A window narrower than its widest narrows it.
        flexShrink: 1,
        maxWidth: "toast",
        paddingVertical: 2.5,
        paddingLeft: 4,
        paddingRight: 4,
        borderRadius: "group",
        borderWidth: "line",
        borderColor: "lineStrong",
        backgroundColor: "float",
        shadow: "lift.onPage",
      },
      when: { closes: { yes: { paddingRight: 2 } } },
    },
    symbol: { base: { color: "bad" } },
    line: {
      base: {
        flexShrink: 1,
        text: "label",
        textWeight: "semibold",
        color: "text",
      },
    },
  },
});
export type ToastLook = typeof toastLook;
