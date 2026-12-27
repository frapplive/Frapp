import { look } from "../look/look";

/**
 * A calendar on the wall: the month's name on a coral band, its days on the
 * same coral with the lights down, and the months to come showing under it. The day picked has a
 * ring drawn round it, and each day a dot for what is on it.
 */
export const wallLook = look({
  name: "wall",
  variants: {
    dot: [
      ...(["plain", "amber", "coral", "sky", "pink"] as const),
      ...(["sand", "lime", "teal", "green"] as const),
    ],
    tone: ["outside", "today"],
    size: ["small"],
  },
  parts: {
    frame: { base: { width: "full", paddingBottom: 2.5 } },
    far: {
      base: {
        position: "absolute",
        left: 2.5,
        right: 2.5,
        bottom: 0,
        height: 8,
        borderRadius: "group",
        backgroundColor: "paper.underFar",
      },
    },
    under: {
      base: {
        position: "absolute",
        left: 1,
        right: 1,
        bottom: 1,
        height: 8,
        borderRadius: "group",
        backgroundColor: "paper.under",
      },
    },
    card: {
      base: {
        width: "full",
        borderRadius: "group",
        overflow: "hidden",
        paper: "ticket.coral",
      },
    },
    band: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        minHeight: 14,
        paddingLeft: 4,
        paddingRight: 2,
        paper: "coral",
      },
      when: { size: { small: { minHeight: 12 } } },
    },
    month: {
      base: {
        flex: 1,
        text: "pageName",
        color: "paper.inkLight",
      },
      when: { size: { small: { text: "title", textWeight: "bold" } } },
    },
    sheet: { base: { width: "full", paddingVertical: 2 } },
    letters: { base: { flexDirection: "row" } },
    letter: {
      base: {
        flex: 1,
        text: "small",
        color: "paper.inkLightMuted",
        textAlign: "center",
      },
    },
    week: { base: { flexDirection: "row" } },
    day: {
      base: {
        width: "full",
        minHeight: 12,
        alignItems: "center",
        gap: 0.5,
      },
    },
    number: {
      base: {
        width: 10,
        maxWidth: "full",
        height: 10,
        alignItems: "center",
        justifyContent: "center",
      },
    },
    ring: {
      base: {
        position: "absolute",
        top: 0,
        left: 0,
        width: "full",
        height: "full",
      },
    },
    ringLine: { base: { stroke: "paper.ring" } },
    digits: {
      base: { text: "title", textWeight: "bold", color: "paper.inkLight" },
      when: {
        tone: {
          outside: { color: "paper.inkLightMuted", textWeight: "regular" },
          today: { color: "paper.inkLate" },
        },
      },
    },
    dots: { base: { flexDirection: "row", gap: 0.5, height: 1.5 } },
    dot: {
      base: { width: 1.5, height: 1.5, borderRadius: "full" },
      when: {
        dot: {
          plain: { backgroundColor: "dot.plain" },
          amber: { backgroundColor: "dot.amber" },
          coral: { backgroundColor: "dot.coral" },
          sky: { backgroundColor: "dot.sky" },
          pink: { backgroundColor: "dot.pink" },
          sand: { backgroundColor: "dot.sand" },
          lime: { backgroundColor: "dot.lime" },
          teal: { backgroundColor: "dot.teal" },
          green: { backgroundColor: "dot.green" },
        },
      },
    },
  },
});
export type WallLook = typeof wallLook;
