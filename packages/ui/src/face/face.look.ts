import { look } from "../look/look";

export const faceLook = look({
  name: "face",
  variants: {
    size: ["tiny", "small", "base", "medium", "large", "strip", "card"],
    shape: ["thing"],
    now: ["here", "away"],
    /** A panel that floats over the page, whose ground the badge's ring is. */
    on: ["float"],
    /** Letters on their chapter's own color. */
    ink: ["dark", "light"],
  },
  parts: {
    frame: {
      base: {
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        borderRadius: "full",
        color: "textMuted",
      },
      when: {
        size: {
          tiny: { width: "faceTiny", height: "faceTiny" },
          small: { width: "faceSmall", height: "faceSmall" },
          base: { width: "face", height: "face" },
          medium: { width: "faceMedium", height: "faceMedium" },
          large: { width: "faceLarge", height: "faceLarge" },
          strip: { width: "faceStrip", height: "faceStrip" },
          card: { width: "faceCard", height: "faceCard" },
        },
        shape: { thing: { borderRadius: "tile" } },
        now: { here: { backgroundColor: "fillActive" } },
      },
    },
    /** The fill of someone away, under their letters and not faded with them. */
    fill: {
      base: {
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: "fillActive",
        opacity: "away",
      },
    },
    photo: {
      base: {
        position: "absolute",
        top: 0,
        left: 0,
        width: "full",
        height: "full",
      },
      when: { now: { away: { opacity: "away" } } },
    },
    /** Over the picture: Frapp's own mark, in the gold Frapp speaks in. */
    gold: {
      base: {
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        borderRadius: "tile",
        borderWidth: "hair",
        borderColor: "houseGoldLine",
      },
    },
    letters: {
      base: { text: "caption", textWeight: "bold", color: "textMuted" },
      when: {
        size: {
          medium: { text: "meta", textWeight: "bold" },
          large: { text: "label", textWeight: "bold" },
          strip: { text: "title", textWeight: "semibold" },
          card: { text: "displaySmall", textWeight: "semibold" },
        },
      },
    },
    /** Outside the face's clip, with a ring that sets it off the picture. */
    badge: {
      base: {
        position: "absolute",
        width: "count",
        height: "count",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
        borderWidth: "pen",
        borderColor: "pane",
        backgroundColor: "faceBadge",
        color: "text",
      },
      when: { on: { float: { borderColor: "float" } } },
    },
    mark: { base: { text: "caption", textWeight: "bold", color: "text" } },
    /**
     * Another chapter's color under its letters, squared as its own mark is.
     * It holds the longest short name there is (six letters) and no more, or
     * a chapter's own spelling of its letters could cover the face.
     */
    chapter: {
      base: {
        position: "absolute",
        minWidth: "icon",
        maxWidth: 12,
        paddingLeft: 0.5,
        paddingRight: 0.5,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "mark",
        borderWidth: "pen",
        borderColor: "pane",
      },
      when: { on: { float: { borderColor: "float" } } },
    },
    said: {
      base: { text: "caption", textWeight: "bold" },
      when: {
        ink: {
          dark: { color: "paper.ink" },
          light: { color: "paper.inkLight" },
        },
      },
    },
  },
});
export type FaceLook = typeof faceLook;
