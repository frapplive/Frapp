import { look } from "../look/look";

/**
 * Something the app has to say over a page, with what to do about it: a bar
 * of one line on its caller's ground, or a card of its own.
 */
export const noticeStripLook = look({
  name: "notice-strip",
  variants: {
    as: ["card"],
    /** The phone's bar floats, so it is no roomier than its words. */
    by: ["touch"],
    says: ["line"],
    tone: ["ok", "warn"],
    /** A card that waits on someone. A bar's ground is its caller's. */
    wash: ["warn"],
    /** A card with no X, so its words keep clear of its edge. */
    end: ["bare"],
  },
  parts: {
    frame: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        minHeight: "controlLarge",
        paddingVertical: 1.5,
        paddingLeft: "controlInset",
        paddingRight: "controlInset",
      },
      when: {
        by: {
          touch: {
            gap: 2,
            paddingVertical: 1,
            paddingLeft: 3,
            paddingRight: 1,
          },
        },
        as: {
          card: {
            flexDirection: "column",
            alignItems: "flex-start",
            gap: 2.5,
            paddingVertical: 0,
            paddingTop: 1,
            paddingBottom: 3,
            paddingLeft: 3.5,
            paddingRight: 1,
            borderRadius: "pane",
            borderWidth: "hair",
            borderColor: "line",
            backgroundColor: "raised",
          },
        },
        wash: {
          warn: { borderColor: "warnEdge", backgroundColor: "warnWash" },
        },
      },
    },
    /** A card's words and its X, over its asks. */
    head: {
      base: {
        width: "full",
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 3,
      },
      when: { end: { bare: { paddingRight: 2.5 } } },
    },
    symbol: {
      base: { color: "textMuted" },
      when: {
        as: { card: { color: "text", paddingTop: 2.5 } },
        tone: { ok: { color: "ok" }, warn: { color: "warn" } },
      },
    },
    /** A bar's one line, its title first. */
    line: {
      base: { flex: 1, text: "label", color: "textMuted" },
      when: {
        by: { touch: { text: "small" } },
        says: { line: { color: "text" } },
      },
    },
    name: { run: true, base: { textWeight: "semibold", color: "text" } },
    /** A card's title over its line. */
    words: { base: { flex: 1, paddingTop: 2 } },
    title: {
      base: { text: "bodyLarge", textWeight: "semibold", color: "text" },
    },
    body: { base: { text: "meta", color: "textMuted" } },
    asks: {
      base: { flexDirection: "row", alignItems: "center", gap: 2 },
      when: {
        as: {
          card: {
            width: "full",
            justifyContent: "flex-end",
            paddingRight: 2.5,
          },
        },
      },
    },
  },
});
export type NoticeStripLook = typeof noticeStripLook;
