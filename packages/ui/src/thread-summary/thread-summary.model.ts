import type { FaceProps } from "../face/face.model";

export type ThreadSummaryProps<Photo = string> = {
  /** Who answered last: up to three of them. */
  faces: readonly (Pick<FaceProps<Photo>, "name" | "src" | "tint"> & {
    id: string;
  })[];
  /** "3 replies". */
  count: string;
  /** "Last reply today at 4 PM". */
  last?: string | null;
  /** Under the viewer's own bubble, at its side. */
  own?: boolean;
};
