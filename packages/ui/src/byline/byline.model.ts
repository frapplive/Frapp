import type { ChapterTagProps } from "../chapter-tag/chapter-tag.model";
import type { NameFlairProps } from "../flair/flair.model";
import type { MessageMark } from "@repo/chat-core/message-marks";

export type SenderNameProps = {
  name: string;
  /** Their role's color, already one that reads here. */
  tint?: string | null;
  /** Whose chapter they speak for, where people from several write. */
  tag?: ChapterTagProps | null;
  /** The season's mark after it. */
  flair?: NameFlairProps | null;
};

export type BylineProps = SenderNameProps & {
  /** Over the viewer's own bubble: its side says whose it is. */
  own?: boolean;
  /** "4:12 PM", "Friday at 4:12 PM". */
  time: string;
  /** A flag on a message in a bubble, whose fill red can't be read on. */
  flag?: MessageMark | null;
};
