import { look } from "../look/look";

/**
 * What happened while someone was away, on one card: since when, a line for
 * each thing with where it was said, and what else there is.
 */
export const recapLook = look({
  name: "recap",
  // Web's stands in the sidebar, over the channels, where it is smaller.
  variants: {
    size: ["small"],
    ink: ["bad"],
    says: ["channel"],
    hover: ["fill"],
    open: ["fill"],
  },
  parts: {
    card: {
      base: {
        paddingBottom: 1,
        borderRadius: "group",
        borderWidth: "hair",
        borderColor: "line",
        backgroundColor: "raised",
        overflow: "hidden",
      },
    },
    head: {
      base: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 2,
        paddingTop: 2,
        paddingBottom: 1.5,
        paddingLeft: "controlInset",
        paddingRight: 1,
      },
      when: {
        size: {
          small: { paddingTop: 1, paddingBottom: 1, paddingLeft: 2.5 },
        },
      },
    },
    named: {
      base: { flex: 1 },
      when: { size: { small: { paddingTop: 1 } } },
    },
    title: {
      base: { text: "body", textWeight: "bold", color: "text" },
      when: { size: { small: { text: "label", textWeight: "semibold" } } },
    },
    quiet: {
      base: { text: "meta", color: "textMuted" },
      when: { size: { small: { text: "small" } } },
    },
    line: {
      base: {
        width: "full",
        minHeight: "touch",
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 3,
        paddingVertical: 1.5,
        paddingLeft: "controlInset",
        paddingRight: "controlInset",
      },
      when: {
        size: {
          small: {
            minHeight: "navRowDense",
            gap: 2.5,
            paddingVertical: 1,
            paddingLeft: 2.5,
            paddingRight: 2.5,
          },
        },
        hover: { fill: { backgroundColor: "fillHover" } },
        open: { fill: { backgroundColor: "fillActive" } },
      },
    },
    /** As tall as the first line of words, so the symbol sits on it. */
    symbol: {
      base: {
        width: "iconSmall",
        height: "line.body",
        alignItems: "center",
        justifyContent: "center",
        color: "textMuted",
      },
      when: {
        size: { small: { height: "line.label" } },
        ink: { bad: { color: "bad" } },
      },
    },
    words: { base: { flex: 1 } },
    says: {
      base: { text: "body", textWeight: "medium", color: "text" },
      when: {
        size: { small: { text: "label", textWeight: "medium" } },
        says: { channel: { textWeight: "semibold" } },
      },
    },
    count: { base: { alignSelf: "center" } },
    /** Where a line of `quiet` words will be. */
    blank: {
      base: { height: "line.meta" },
      when: { size: { small: { height: "line.small" } } },
    },
    mark: {
      base: {
        width: "iconSmall",
        height: "iconSmall",
        borderRadius: "bar",
        backgroundColor: "fillActive",
      },
    },
    foot: {
      base: {
        minHeight: "control",
        flexDirection: "row",
        alignItems: "center",
        paddingRight: "controlInset",
      },
      when: {
        size: { small: { minHeight: "navRowDense", paddingRight: 2.5 } },
      },
    },
    more: { base: { flex: 1 } },
    whose: { base: { text: "small", color: "textFaint" } },
  },
});
export type RecapLook = typeof recapLook;
