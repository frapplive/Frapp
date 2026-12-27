import { look } from "../look/look";

/** What has happened, newest first, each joined to the one before it. */
export const historyLook = look({
  name: "history",
  variants: { at: ["last"] },
  parts: {
    frame: { base: { width: "full" } },
    item: { base: { width: "full", flexDirection: "row", gap: 2.5 } },
    side: { base: { width: "controlSmall", alignItems: "center", gap: 1.5 } },
    symbol: {
      base: { height: 6, alignItems: "center", justifyContent: "center" },
    },
    thread: {
      base: { flexGrow: 1, width: 0.5, backgroundColor: "lineStrong" },
    },
    words: {
      base: { flex: 1, paddingBottom: 4.5 },
      when: { at: { last: { paddingBottom: 0 } } },
    },
    title: { base: { text: "bodyLarge", color: "text" } },
    line: { base: { text: "label", color: "textMuted" } },
    end: {
      base: { height: 6, alignItems: "center", justifyContent: "center" },
    },
  },
});
export type HistoryLook = typeof historyLook;
