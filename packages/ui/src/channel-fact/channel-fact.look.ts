import { look } from "../look/look";

/** A label and its answer, a third and two thirds of the row. */
export const channelFactLook = look({
  name: "channel-fact",
  variants: { answer: ["control", "under"] },
  parts: {
    row: {
      base: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 2,
        minHeight: "rowCompact",
        paddingVertical: 2.5,
        paddingLeft: "controlInset",
        paddingRight: "controlInset",
      },
      when: { answer: { control: { alignItems: "center" } } },
    },
    label: {
      base: { width: "third", paddingTop: 1, text: "meta", color: "textMuted" },
      when: { answer: { under: { width: "full" } } },
    },
    value: { base: { flex: 1, text: "label", color: "text" } },
  },
});
export type ChannelFactLook = typeof channelFactLook;
