import type { Upload, UploadCoverProps } from "./upload-cover.model";

/** Every way an upload can stand, and what covers it. */
export const uploadCoverStates: Record<
  string,
  {
    upload: Upload;
    retries: boolean;
    offline?: boolean;
    shows: UploadCoverProps["shows"];
  }
> = {
  "going up": {
    upload: { status: "uploading", progress: 0.4 },
    retries: true,
    shows: "ring",
  },
  "waiting for the connection": {
    upload: { status: "uploading", progress: 0 },
    retries: true,
    offline: true,
    shows: "nothing",
  },
  "didn't upload": {
    upload: { status: "failed", progress: 0 },
    retries: true,
    shows: "retry",
  },
  "didn't upload, and can't be tried again": {
    upload: { status: "failed", progress: 0 },
    retries: false,
    shows: "nothing",
  },
  in: {
    upload: { status: "ready", progress: 1 },
    retries: true,
    shows: null,
  },
};
