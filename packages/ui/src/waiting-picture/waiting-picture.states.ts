import { gifComposerCard } from "@repo/chat-core/composer-card";
import type { WaitingGifProps, WaitingUpload } from "./waiting-picture.model";

/** A few pixels of color, stretched to fill the tile. */
export const SAMPLE_PICTURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGO41pNQkbCCwaNgmoyGBwAqEAUdS4r/NAAAAABJRU5ErkJggg==";

const flyer = {
  key: "1",
  name: "flyer.png",
  picture: SAMPLE_PICTURE,
  progress: 0,
} as const;

/** Every state a waiting photo or file can be in, and what it draws. */
export const waitingUploadStates: Record<
  string,
  {
    upload: WaitingUpload;
    retries: boolean;
    draws: {
      /** Grey, with this in its middle. */
      cover: "ring" | "retry" | "nothing" | null;
      picture: boolean;
      words: string[];
    };
  }
> = {
  "a photo going up": {
    upload: { ...flyer, status: "uploading", progress: 0.4 },
    retries: true,
    draws: { cover: "ring", picture: true, words: [] },
  },
  "a photo that is in": {
    upload: { ...flyer, status: "ready", progress: 1 },
    retries: true,
    draws: { cover: null, picture: true, words: [] },
  },
  "a photo that didn't upload": {
    upload: { ...flyer, status: "failed", reason: "It's too big" },
    retries: true,
    draws: { cover: "retry", picture: true, words: [] },
  },
  "one that can't be tried again": {
    upload: { ...flyer, status: "failed" },
    retries: false,
    draws: { cover: "nothing", picture: true, words: [] },
  },
  "a video going up, with how long it runs": {
    upload: { ...flyer, status: "uploading", progress: 0.4, length: "0:42" },
    retries: true,
    draws: { cover: "ring", picture: true, words: ["0:42"] },
  },
  "a video, with how long it runs": {
    upload: { ...flyer, status: "ready", progress: 1, length: "0:42" },
    retries: true,
    draws: { cover: null, picture: true, words: ["0:42"] },
  },
  "a file that is no picture": {
    upload: {
      ...flyer,
      name: "bylaws.pdf",
      picture: null,
      status: "ready",
      progress: 1,
    },
    retries: true,
    draws: { cover: null, picture: false, words: ["bylaws.pdf"] },
  },
};

const wave = gifComposerCard({
  id: "g1",
  url: SAMPLE_PICTURE,
  width: 400,
  height: 200,
  title: "A wave",
} as Parameters<typeof gifComposerCard>[0]);
const waits = {
  card: wave,
  picture: wave.face.picture!,
  sending: false,
  still: false,
};

/** Every state a waiting GIF can be in. */
export const waitingGifStates: Record<
  string,
  Pick<WaitingGifProps, "card" | "picture" | "sending" | "still">
> = {
  "a GIF": waits,
  "a GIF held still": { ...waits, still: true },
  "a GIF on its way with Send": { ...waits, sending: true },
};
