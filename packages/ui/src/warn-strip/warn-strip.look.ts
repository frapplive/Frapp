import { look } from "../look/look";

/** A strip on top of a page that says what waits, with what answers it. */
export const warnStripLook = look({
  name: "warn-strip",
  variants: {},
  parts: {
    frame: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        columnGap: 3,
        rowGap: 2,
        paddingVertical: 2.5,
        paddingLeft: "controlInset",
        paddingRight: "controlInset",
        borderRadius: "group",
        borderWidth: "line",
        borderColor: "warnEdge",
        backgroundColor: "warnWash",
      },
    },
    says: {
      base: { flex: 1, flexDirection: "row", alignItems: "center", gap: 3 },
    },
    symbol: { base: { color: "warn" } },
    lead: {
      base: { flex: 1, text: "label", textWeight: "semibold", color: "text" },
    },
  },
});
export type WarnStripLook = typeof warnStripLook;
