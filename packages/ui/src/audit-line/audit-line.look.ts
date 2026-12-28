import { look } from "../look/look";

/** One quiet line for a change to the chapter. */
export const auditLineLook = look({
  name: "audit-line",
  variants: {},
  parts: {
    line: { base: { flexShrink: 1, text: "meta", color: "textMuted" } },
    /** When it was, and that it is pinned. */
    aside: { run: true, base: { text: "small", color: "textMuted" } },
  },
});
export type AuditLineLook = typeof auditLineLook;
