export type PictureMarkProps = {
  /** `kind`: "GIF", on one held still. `length`: "0:42", on a video. */
  says: "kind" | "length";
  words: string;
};
