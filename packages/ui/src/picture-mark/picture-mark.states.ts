import type { PictureMarkProps } from "./picture-mark.model";

export const pictureMarkStates: Record<string, PictureMarkProps> = {
  "a GIF held still": { says: "kind", words: "GIF" },
  "a video's length": { says: "length", words: "0:42" },
  "the length of one still going up": {
    says: "length",
    words: "0:42",
    covered: true,
  },
};
