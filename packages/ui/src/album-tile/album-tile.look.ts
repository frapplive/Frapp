import { look } from "../look/look";

/**
 * One album on Photos: its cover, with its name and how many photos it has
 * on the cover's foot. How tall it is differs: each app lays them out itself.
 */
export const albumTileLook = look({
  name: "album-tile",
  variants: {
    by: ["touch"],
    /** The newest, larger than the rest. */
    size: ["lead"],
  },
  parts: {
    frame: {
      base: {
        justifyContent: "flex-end",
        overflow: "hidden",
        borderRadius: "group",
        backgroundColor: "fillActive",
      },
    },
    // An album with no photos.
    empty: {
      base: {
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        alignItems: "center",
        justifyContent: "center",
        color: "textFaint",
      },
    },
    words: {
      base: { paddingLeft: 4, paddingRight: 4, paddingBottom: 3.5 },
      when: {
        by: {
          touch: {
            paddingLeft: "screenInset",
            paddingRight: "screenInset",
            paddingBottom: 3,
          },
        },
      },
    },
    name: { base: { flexDirection: "row", alignItems: "center", gap: 1.5 } },
    title: {
      base: { flexShrink: 1, text: "title", color: "text" },
      when: { size: { lead: { text: "heading" } } },
    },
    lock: { base: { color: "textOnPhoto" } },
    count: { base: { text: "meta", color: "textOnPhoto" } },
  },
});
export type AlbumTileLook = typeof albumTileLook;
