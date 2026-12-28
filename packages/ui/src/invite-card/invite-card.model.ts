/** In points, from the picture's top left. */
type Box = { left: number; top: number; width: number; height: number };

export type InviteCardProps = {
  /** The chapter's own house as its link's picture has it (`linkPicture`). */
  house: {
    width: number;
    height: number;
    /** Clear where the chapter's color goes. */
    picture: string;
    /** That color, under the picture. */
    paint: readonly { box: Box; colour: string }[];
    /** On the flag and over the door, over it. */
    letters: readonly { box: Box; colour: string; text: string }[];
  };
  /** Who asks, and to what. */
  invited: string;
  /** Where the link leads. */
  site: string;
};
