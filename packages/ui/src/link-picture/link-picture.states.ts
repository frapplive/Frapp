import { SAMPLE_PICTURE } from "../waiting-picture/waiting-picture.states";
import type { LinkPictureProps } from "./link-picture.model";

export const linkPictureStates: Record<
  string,
  Omit<LinkPictureProps, "mark">
> = {
  "its picture": { src: SAMPLE_PICTURE },
  "its picture on its way": { src: null },
  "no picture": {},
};
