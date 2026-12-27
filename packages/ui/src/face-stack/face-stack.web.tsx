import { Children } from "react";
import { webLook } from "../look/web";
import type { FaceStackLook } from "./face-stack.look";
import { type FaceStackProps, stackedPicks } from "./face-stack.model";

const uiClass = webLook<FaceStackLook>("face-stack");

export function FaceStack({
  ringed = false,
  faceClasses,
  children,
}: FaceStackProps & {
  /** For one that hides where the row is narrow, by its place in the stack. */
  faceClasses?: readonly (string | undefined)[];
}) {
  return (
    <span className={uiClass("frame")}>
      {Children.toArray(children).map((face, at) => (
        <span
          key={at}
          className={uiClass(
            "face",
            stackedPicks(at, ringed, "pane"),
            faceClasses?.[at],
          )}
        >
          {face}
        </span>
      ))}
    </span>
  );
}
