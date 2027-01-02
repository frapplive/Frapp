import { MESSAGE_WORDS } from "@repo/validation";
import type { SymbolName } from "../symbol/symbol.model";

/** One photo opened large, or a video. */
export type ViewerPhoto<Source> = {
  id: string;
  /** What a screen reader hears for it: a file's name, "Photo 3 of 21". */
  label: string;
  original: Source;
  /**
   * A smaller copy: under the original while that loads on the phone, and in
   * web's strip of thumbnails. A video's first frame.
   */
  preview?: Source | null;
  /** Its link couldn't be read, so it says so rather than wait. */
  broken?: boolean;
  /** It plays, with the platform's own controls, and doesn't zoom. */
  video?: boolean;
};

type Said = {
  label: string;
  symbol: SymbolName;
  /** Its recorded name (`press-name`), where its label is built. */
  track?: string;
};

/** Something to do with the photo shown: Save, Copy Image, Reply. */
export type PhotoAction = Said & {
  onPress: () => void;
  /** It is running, or its photo's link is still coming. */
  busy?: boolean;
  /** It goes somewhere else, so the viewer closes first: Reply. */
  leaves?: boolean;
  /** What most people open a photo to do: the button of the phone's bar. */
  main?: boolean;
};

/** One the browser does by itself: a link that saves the file. */
export type PhotoLink = Said & { link: { href: string; name?: string } };

export type PhotoViewerProps<Source> = {
  photos: readonly ViewerPhoto<Source>[];
  /** The one shown, or null while the viewer is closed. */
  openId: string | null;
  onShow: (id: string) => void;
  onClose: () => void;
  /** What it is from: who sent it, the album's name, the task's. */
  title: string;
};

/** Which one of how many: "2 of 3". One alone has no place. */
export const photoPlace = (index: number, total: number): string | null =>
  total > 1 ? MESSAGE_WORDS.photoPlace(index + 1, total) : null;
