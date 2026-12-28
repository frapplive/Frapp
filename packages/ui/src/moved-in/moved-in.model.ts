import type { FaceProps } from "../face/face.model";

/** Whose room it is. */
export type MovedInProps = { name: string } & Pick<FaceProps, "src">;
