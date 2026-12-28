import { look } from "../look/look";

/** The GIFs there are to pick from, in two columns at their own heights. */
export const gifGridLook = look({
  name: "gif-grid",
  variants: {
    // The last search's, while the next one loads.
    now: ["waiting"],
    // One of their favorites.
    star: ["kept"],
    // One that hasn't loaded, holding its place.
    place: ["tall", "short"],
    press: ["tile"],
  },
  parts: {
    grid: {
      base: { flexDirection: "row", alignItems: "flex-start", gap: 2 },
      when: { now: { waiting: { opacity: "pressed" } } },
    },
    column: { base: { flex: 1, minWidth: 0, gap: 2 } },
    tile: {
      base: {
        width: "full",
        overflow: "hidden",
        borderRadius: "tile",
        backgroundColor: "fillActive",
      },
      when: {
        place: { tall: { height: "photo" }, short: { height: "rowLarge" } },
        press: { tile: { opacity: "pressed" } },
      },
    },
    // On the tile's corner.
    star: {
      base: {
        position: "absolute",
        top: 1,
        right: 1,
        width: "controlSmall",
        height: "controlSmall",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "button",
        backgroundColor: "float",
        color: "text",
      },
      when: { star: { kept: { color: "warn" } } },
    },
  },
});
export type GifGridLook = typeof gifGridLook;
