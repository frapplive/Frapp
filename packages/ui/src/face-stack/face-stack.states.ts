import type { FaceStackProps } from "./face-stack.model";

/** Every way faces are stacked. */
export const faceStackStates: Record<string, Pick<FaceStackProps, "ringed">> = {
  several: {},
  "several over a photo": { ringed: true },
};
