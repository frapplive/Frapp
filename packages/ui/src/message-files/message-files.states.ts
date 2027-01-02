import type {
  FileUpload,
  MessageFileProps,
  MessageGifProps,
  MessagePhotoProps,
} from "./message-files.model";

const WIDE = { width: 640, height: 400 };

export const messagePhotoStates: Record<
  string,
  Omit<MessagePhotoProps, "children">
> = {
  "one of several photos": {},
  "a photo on its own": { whole: WIDE },
  "a tall photo on its own": { whole: { width: 300, height: 600 } },
  "a video": { whole: WIDE, video: true, length: "0:42" },
};

/** One of the sender's own, before the message has gone. */
export const messageUploadStates: Record<string, FileUpload> = {
  "going up": { shows: "ring", progress: 0.4 },
  "waiting for the connection": { shows: "nothing", progress: 0 },
  "that didn't upload": { shows: "retry", progress: 0 },
  "that is in": { shows: null, progress: 1 },
};

export const messageGifStates: Record<
  string,
  Omit<MessageGifProps, "children">
> = {
  "a GIF": { edges: WIDE, title: "Cheering", still: false, playing: true },
  "a GIF on its way": {
    edges: WIDE,
    title: "Cheering",
    still: false,
    playing: true,
    sending: true,
  },
  "a GIF held still": {
    edges: WIDE,
    title: "Cheering",
    still: true,
    playing: false,
  },
};

export const messageFileStates: Record<string, MessageFileProps> = {
  "a file": { name: "Formal budget.xlsx", size: "48 KB" },
  "a long name": {
    name: "Minutes from the chapter meeting on the first Sunday of November.pdf",
    size: "1.2 MB",
  },
  "a file of unknown size": { name: "Bylaws.pdf" },
  "a file still being read": {},
};
