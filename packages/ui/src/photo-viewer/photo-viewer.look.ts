import { look } from "../look/look";

/** A photo opened large, bare on the ground. */
export const photoViewerLook = look({
  name: "photo-viewer",
  variants: {
    // The thumbnail of the one that is open.
    now: ["open"],
    hover: ["thumb"],
  },
  parts: {
    // Over the photo on web: what it is from, then what can be done with it.
    top: {
      base: {
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        height: "paneHeader",
        paddingLeft: 5,
        paddingRight: 3.5,
      },
    },
    from: { base: { flex: 1, minWidth: 0 } },
    name: { base: { text: "body", textWeight: "semibold", color: "text" } },
    meta: { base: { text: "meta", color: "textMuted" } },
    place: { base: { text: "meta", color: "textMuted" } },
    // In the photo's place, when it can't be shown.
    failed: { base: { text: "body", textAlign: "center", color: "textMuted" } },
    // Each side of the photo, which steps to the one before or after.
    side: {
      base: {
        width: "viewerSide",
        alignItems: "center",
        justifyContent: "center",
        color: "textMuted",
      },
    },
    arrow: {
      base: {
        width: "control",
        height: "control",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "button",
      },
    },
    // A message's others, under the one shown.
    strip: {
      base: {
        flexDirection: "row",
        justifyContent: "center",
        gap: 2,
        paddingBottom: 4.5,
      },
    },
    thumb: {
      base: {
        // Ten of them narrow to fit a phone's window.
        flexShrink: 1,
        width: "controlLarge",
        height: "controlLarge",
        overflow: "hidden",
        borderWidth: "hair",
        borderColor: "line",
        borderRadius: "chip",
        backgroundColor: "fillActive",
      },
      when: {
        now: { open: { borderColor: "text" } },
        hover: { thumb: { borderColor: "lineStrong" } },
      },
    },
  },
});
export type PhotoViewerLook = typeof photoViewerLook;
