import { look } from "../look/look";

/** "Unread below", over a list while an unread row is out of view that way. */
export const unreadPillLook = look({
  name: "unread-pill",
  variants: { hover: ["fill"], press: ["fill"] },
  parts: {
    pill: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1.5,
        height: "controlSmall",
        paddingLeft: 3,
        paddingRight: 3,
        borderRadius: "button",
        backgroundColor: "mainButton",
        color: "onMainButton",
        shadow: "bar",
      },
      when: {
        hover: { fill: { backgroundColor: "mainButtonHover" } },
        press: { fill: { backgroundColor: "mainButtonPressed" } },
      },
    },
    words: {
      base: { text: "small", textWeight: "bold", color: "onMainButton" },
    },
  },
});
export type UnreadPillLook = typeof unreadPillLook;
