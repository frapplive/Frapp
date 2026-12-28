import { look } from "../look/look";

/**
 * A picture waiting in the message box until Send: a photo or a file as a
 * square (Paul, 2026-12-17, after ChatGPT's and Gemini's boxes), a GIF whole and at its own shape. Each has its own remove, half
 * outside its corner.
 */
export const waitingPictureLook = look({
  name: "waiting-picture",
  variants: {
    of: ["square", "whole"],
    now: ["sending"],
    hover: ["fill"],
    press: ["down"],
  },
  parts: {
    place: {
      base: {},
      when: {
        of: {
          square: { width: 16, height: 16 },
          whole: { alignSelf: "flex-start" },
        },
        now: { sending: { opacity: "inFlight" } },
      },
    },
    frame: {
      base: {
        overflow: "hidden",
        borderRadius: "tile",
        borderWidth: "hair",
        borderColor: "lineStrong",
        backgroundColor: "fillActive",
      },
      when: { of: { square: { width: 16, height: 16 } } },
    },
    /** A file that is no picture: its symbol, over its name. */
    file: {
      base: {
        width: "full",
        height: "full",
        alignItems: "center",
        justifyContent: "center",
        gap: 1,
        paddingLeft: 1.5,
        paddingRight: 1.5,
      },
    },
    fileName: {
      base: {
        maxWidth: "full",
        text: "small",
        textAlign: "center",
        color: "textMuted",
      },
    },
    /** Grey until it is in, with the ring or the retry symbol in its middle. */
    cover: {
      base: {
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "scrim",
      },
    },
    remove: {
      base: {
        position: "absolute",
        width: "icon",
        height: "icon",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
        borderWidth: "hair",
        borderColor: "lineStrong",
        backgroundColor: "float",
      },
      when: {
        hover: { fill: { backgroundColor: "fillActive" } },
        press: { down: { backgroundColor: "fillActive" } },
      },
    },
  },
});
export type WaitingPictureLook = typeof waitingPictureLook;
