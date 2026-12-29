import { look } from "../look/look";

/**
 * One chapter at an event, in its own color: dark while it has sent too few,
 * and lit along the top once it has sent enough. The colors are the chapter's,
 * so the drawing cuts it from them (`plateOf`).
 */
export const chapterTileLook = look({
  name: "chapter-tile",
  variants: { ink: ["dark", "light"] },
  parts: {
    frame: {
      base: {
        flexGrow: 1,
        width: "full",
        borderRadius: "group",
        shadow: "paper",
      },
    },
    cut: {
      base: {
        flexGrow: 1,
        width: "full",
        borderRadius: "group",
        overflow: "hidden",
      },
    },
    top: {
      base: {
        width: "full",
        minHeight: "control",
        flexDirection: "row",
        alignItems: "center",
        gap: 1,
        paddingLeft: 3,
        paddingRight: 3,
      },
    },
    letters: {
      base: {
        flex: 1,
        text: "title",
        textWeight: "bold",
        color: "paper.inkLight",
      },
      when: { ink: { dark: { color: "paper.ink" } } },
    },
    done: {
      base: { color: "paper.inkLight" },
      when: { ink: { dark: { color: "paper.ink" } } },
    },
    rest: {
      base: {
        width: "full",
        flexGrow: 1,
        gap: 2,
        paddingTop: 1.5,
        paddingBottom: 3,
        paddingLeft: 3,
        paddingRight: 3,
      },
    },
    // Room for two lines whatever the name, so every tile is one height.
    name: {
      base: {
        flexGrow: 1,
        minHeight: 10,
        width: "full",
        text: "label",
        textWeight: "semibold",
        color: "paper.inkLight",
      },
    },
    count: { base: { text: "meta", color: "paper.inkLightMuted" } },
    track: {
      base: {
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        height: 1,
        backgroundColor: "paper.labelNight",
      },
    },
    fill: { base: { height: "full" } },
  },
});
export type ChapterTileLook = typeof chapterTileLook;
