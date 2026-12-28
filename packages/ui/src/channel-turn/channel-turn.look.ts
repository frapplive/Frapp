import { look } from "../look/look";

/** Frapp's answer among a channel's messages: its own gold round a dark card. */
export const channelTurnLook = look({
  name: "channel-turn",
  variants: { by: ["touch"] },
  parts: {
    frame: {
      base: {
        gap: 3,
        paddingVertical: 3.5,
        paddingLeft: 4,
        paddingRight: 4,
        borderRadius: "pane",
        borderWidth: "hair",
        borderColor: "houseGoldLine",
        backgroundColor: "pane",
        shadow: "askGlow",
      },
    },
    head: {
      base: { flexDirection: "row", alignItems: "flex-start", gap: 2 },
      when: { by: { touch: { gap: 0 } } },
    },
    names: { base: { flex: 1, gap: 1 } },
    name: { base: { flexDirection: "row", alignItems: "center", gap: 2 } },
    only: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 1.5,
        color: "textMuted",
      },
    },
    onlyWords: { base: { text: "meta", color: "textMuted" } },
  },
});
export type ChannelTurnLook = typeof channelTurnLook;
