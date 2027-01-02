export type PictureMarkProps = {
  /** `kind`: "GIF", on one held still. `length`: "0:42", on a video. */
  says: "kind" | "length";
  words: string;
  /** Over the grey a waiting picture is under, with its ring in the middle. */
  covered?: boolean;
};
