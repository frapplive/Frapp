/** How far across its line a bar runs. */
export type SkeletonWidth = "short" | "medium" | "long" | "full";

export type SkeletonLineProps = {
  width?: SkeletonWidth;
  /** Which line it stands for: a row's title, its meta line, or large words. */
  size?: "title" | "meta" | "display";
};

/** The type roles words load in. */
export type SkeletonWordsRole =
  | "pageName"
  | "displayLarge"
  | "display"
  | "heading"
  | "title"
  | "body"
  | "label"
  | "meta";

export type SkeletonWordsProps = {
  width?: SkeletonWidth;
  /** The type role of the words. */
  size?: SkeletonWordsRole;
  /** In the middle of its column: a name under a face. */
  centered?: boolean;
};

/** The bar that stands for words of a role. */
export const BAR_OF: Record<
  SkeletonWordsRole,
  NonNullable<SkeletonLineProps["size"]>
> = {
  pageName: "display",
  displayLarge: "display",
  display: "display",
  heading: "title",
  title: "title",
  body: "title",
  label: "meta",
  meta: "meta",
};

export type SkeletonFaceProps = {
  /** `base` is a message's on the phone. */
  size?: "small" | "base" | "medium" | "large" | "strip" | "card";
};

export type SkeletonRowProps = {
  /**
   * `member` is a Directory row's bigger face, `file` a file's own tile, and
   * `circle` a task's row.
   */
  lead?: "person" | "member" | "thing" | "file" | "circle" | "none";
  /** Whether that row has a line under its title. */
  meta?: boolean;
  width?: SkeletonWidth;
};

export type SkeletonTicketProps = {
  /** The bigger one that comes next. */
  next?: boolean;
  /** The small one atop Chat. */
  small?: boolean;
  /** A meeting's, which stands beside its day. */
  meeting?: boolean;
  /** A plate that is one line of a list (`SmallPlate`). */
  plate?: boolean;
  /** The height it had when it was last here, where the device kept it. */
  height?: number;
};

export type SkeletonControlProps = {
  size?: "large" | "base" | "small" | "chip" | "switch";
  /**
   * How wide, when it doesn't fill its line: `picker` and `pill` hold their
   * usual words, `time` two of them, and `mark` a symbol or a figure.
   */
  width?: "half" | "picker" | "pill" | "time" | "mark";
};

export type SkeletonHeadingProps = {
  /** `day`: a day's own line, with no room for an action beside it. */
  over?: "section" | "day";
};

/** One pick of a variant whose first option is the look's own. */
export const ticketKind = ({
  next,
  small,
  meeting,
  plate,
}: SkeletonTicketProps) =>
  next
    ? "next"
    : small
      ? "small"
      : meeting
        ? "meeting"
        : plate
          ? "plate"
          : undefined;
