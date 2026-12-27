import { look } from "../look/look";

/**
 * What is new, in the main button's color, so it reads at a glance. Never in
 * the chapter's, which marks only what is selected, on or a link.
 */
export const unreadLook = look({
  name: "unread",
  variants: { size: ["base"] },
  parts: {
    dot: {
      base: {
        width: "dot",
        height: "dot",
        borderRadius: "full",
        backgroundColor: "mainButton",
      },
    },
    count: {
      base: {
        minWidth: "countSmall",
        height: "countSmall",
        alignItems: "center",
        justifyContent: "center",
        paddingLeft: 1.5,
        paddingRight: 1.5,
        borderRadius: "full",
        backgroundColor: "mainButton",
      },
      when: { size: { base: { minWidth: "count", height: "count" } } },
    },
    figure: {
      base: { text: "small", textWeight: "bold", color: "onMainButton" },
    },
  },
});
export type UnreadLook = typeof unreadLook;
