import { look } from "../look/look";

/** Whether one step of a list is done: an empty ring, or a green tick. */
export const doneMarkLook = look({
  name: "done-mark",
  variants: { state: ["done"] },
  parts: {
    frame: {
      base: {
        width: "faceSmall",
        height: "faceSmall",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "full",
        borderWidth: "pen",
        borderColor: "controlMark",
        color: "ground",
      },
      when: { state: { done: { borderColor: "ok", backgroundColor: "ok" } } },
    },
  },
});
export type DoneMarkLook = typeof doneMarkLook;
