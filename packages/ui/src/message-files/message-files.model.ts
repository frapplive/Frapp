import { gifBoxSize } from "@repo/chat-core/types";
import { size } from "@repo/theme/tokens";
import { MESSAGE_WORDS } from "@repo/validation";
import type { ReactNode } from "react";

export type PictureEdges = { width: number; height: number };

export type MessagePhotoProps = {
  /** What it measures, when it is the only one: it keeps its own shape. */
  whole?: PictureEdges | null;
  /** A video, by its first frame. */
  video?: boolean;
  /** How long a video runs: "0:42". */
  length?: string | null;
  /** The picture. Without one it holds its place. */
  children?: ReactNode;
};

export type MessageGifProps = {
  edges: PictureEdges;
  title: string;
  /** Held on its first frame, by the member's own setting. */
  still: boolean;
  /** Playing, where it is held still. */
  playing: boolean;
  /** Still on its way. */
  sending?: boolean;
  children: ReactNode;
};

export type MessageFileProps = {
  /** Without one it holds a file's place. */
  name?: string;
  /** How large it is: "240 KB". */
  size?: string | null;
};

/**
 * What came with a message, in one column. `own` is the viewer's own message
 * in Bubbles, which sits on the right.
 */
export type OwnSide = { own?: boolean };

const ALONE = { width: size.photoAlone, height: size.photoAlone };

/** The size a lone picture of this shape is drawn at, at its largest. */
export const wholeBox = (edges: PictureEdges) => gifBoxSize(edges, ALONE);

/**
 * The same, held to the room the row has: past it, the width gives and the
 * shape holds.
 */
export function wholeShape(edges: PictureEdges) {
  return {
    width: wholeBox(edges).width,
    maxWidth: "100%",
    // A banner of a picture still answers a finger.
    minHeight: size.touch,
    aspectRatio: edges.width / edges.height,
  } as const;
}

/** Photos and files dim while they are on their way, as the words do. */
export const allPicks = (sending: boolean) =>
  ({ state: sending ? "sending" : undefined }) as const;

/** How a lone GIF stands. */
export const gifPicks = (own: boolean, sending: boolean) =>
  ({
    of: "whole",
    alone: "gif",
    side: own ? "own" : undefined,
    state: sending ? "sending" : undefined,
  }) as const;

/** What a photo or a video says, before a press opens it. */
export const photoSays = (
  name: string,
  { video, length }: Pick<MessagePhotoProps, "video" | "length">,
) =>
  video
    ? MESSAGE_WORDS.playVideo(name, length ?? null)
    : MESSAGE_WORDS.openPhoto(name);

/**
 * What a press on each is recorded as in PostHog, the same on both sides.
 * Never the file's own name (`@repo/observability`'s `ui-events.ts`).
 */
export const MESSAGE_FILE_PRESS = {
  photo: "Open photo",
  video: "Open video",
  gif: "Play GIF",
  open: "Open file",
  download: "Download file",
} as const;
