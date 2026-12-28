/** How dark a photo is made, at a place from its top (0) to its foot (1). */
type FadeStop = { at: number; dark: number };

export type PhotoFadeProps = {
  stops: readonly FadeStop[];
  /** The surface a photo that ends in one goes into. */
  into?: "ground" | "pane";
};
