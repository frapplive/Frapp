import { look } from "../look/look";

/** What came with a message: its photos and videos, its GIF and its files. */
export const messageFilesLook = look({
  name: "message-files",
  variants: {
    // The viewer's own message in Bubbles: on the right.
    side: ["own"],
    // One among several is a square; one alone keeps its own shape.
    of: ["square", "whole"],
    // On its own under the words, not in a row of others.
    alone: ["gif"],
    hover: ["fill"],
    press: ["fill"],
    state: ["sending"],
  },
  parts: {
    all: {
      base: { alignSelf: "stretch", gap: 1.5, marginTop: 1.5 },
      when: { state: { sending: { opacity: "inFlight" } } },
    },
    photos: {
      base: { flexDirection: "row", flexWrap: "wrap", gap: 1.5 },
      when: {
        side: { own: { alignSelf: "flex-end", justifyContent: "flex-end" } },
      },
    },
    photo: {
      base: {
        alignSelf: "flex-start",
        overflow: "hidden",
        borderRadius: "tile",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "fillActive",
      },
      when: {
        of: { square: { width: "photo", height: "photo" } },
        alone: { gif: { marginTop: 1.5 } },
        side: { own: { alignSelf: "flex-end" } },
        state: { sending: { opacity: "inFlight" } },
      },
    },
    file: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        height: "rowCompact",
        paddingLeft: 3,
        paddingRight: 3,
        borderRadius: "control",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "fillHover",
      },
      when: {
        side: { own: { alignSelf: "flex-end" } },
        hover: { fill: { backgroundColor: "fillActive" } },
        press: { fill: { backgroundColor: "fillActive" } },
      },
    },
    name: { base: { flexShrink: 1, text: "label", color: "text" } },
    /** Muted, not faint: its fill is near enough the wash behind it. */
    size: { base: { text: "small", color: "textMuted" } },
    failed: {
      base: { marginTop: 1, text: "meta", color: "bad" },
      when: { side: { own: { textAlign: "right" } } },
    },
  },
});
export type MessageFilesLook = typeof messageFilesLook;
