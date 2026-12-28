import type { FaceProps } from "../face/face.model";

/** Whose face stands beside a message, in the season's hat or not. */
export type SenderFaceProps<Photo = string> = Pick<
  FaceProps<Photo>,
  "src" | "tint"
> & { name: string; hat?: boolean };
