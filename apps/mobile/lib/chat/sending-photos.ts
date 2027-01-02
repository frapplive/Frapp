import * as FileSystem from "expo-file-system/legacy";
import type { OutboxRow } from "@repo/chat-core/adapters";
import { filesOnTheirWay } from "@repo/chat-core/sending-files";
import type { StagedUploadResult } from "@repo/chat-core/staged-uploads";
import { MESSAGE_WORDS } from "@repo/validation";
import { chatNetworkState } from "./chat-network-state";
import {
  chatUpload,
  type PickedChatPhoto,
  type RequestUploadUrls,
} from "./attachment-upload";
import {
  type NewStagedPhoto,
  releaseStagedPhoto,
  stagedPhotos,
} from "./staged-photos";
import { readyVideoOf, videoPosterUri } from "./video-files";

/**
 * A photo or video of a message whose files aren't all up, as the outbox
 * keeps it. A video's first frame and the copy made ready to send are found
 * again by its `name` (`video-files.ts`), so neither address is kept.
 */
type KeptPhoto = Pick<
  PickedChatPhoto["asset"],
  "uri" | "fileName" | "mimeType" | "width" | "height" | "fileSize" | "takenAt"
> & {
  /** Left out for a photo, as every one kept before videos is. */
  kind?: "video";
  video?: { seconds: number | null; name?: string };
  /** What its tile drew it at: a video's, from its first frame. */
  drawn?: { width: number | null; height: number | null };
};

/**
 * Stands for the phone's cache folder in a kept photo's address. iOS moves the
 * folder when the app is updated, and the photos in it move with it.
 */
const CACHE = "cache:/";

function keep({ asset, video, width, height }: PickedChatPhoto): KeptPhoto {
  const { uri, fileName, mimeType, fileSize, takenAt } = asset;
  const folder = FileSystem.cacheDirectory;
  return {
    uri:
      folder && uri.startsWith(folder) ? CACHE + uri.slice(folder.length) : uri,
    fileName,
    mimeType,
    width: asset.width,
    height: asset.height,
    fileSize,
    takenAt,
    ...(video ? { kind: "video", video, drawn: { width, height } } : {}),
  };
}

function bringBack(kept: KeptPhoto): PickedChatPhoto {
  const uri = kept.uri.startsWith(CACHE)
    ? (FileSystem.cacheDirectory ?? "") + kept.uri.slice(CACHE.length)
    : kept.uri;
  const { kind, video, drawn, ...asset } = kept;
  if (kind !== "video" || !video) {
    return {
      previewUri: uri,
      width: kept.width > 0 ? kept.width : null,
      height: kept.height > 0 ? kept.height : null,
      asset: { ...asset, uri },
    };
  }
  return {
    previewUri: video.name ? videoPosterUri(video.name) : "",
    width: drawn?.width ?? (kept.width > 0 ? kept.width : null),
    height: drawn?.height ?? (kept.height > 0 ? kept.height : null),
    video,
    asset: { ...asset, uri, type: "video" },
  };
}

/** The messages sent while their photos were still going up (#9543). */
export const sendingPhotos = filesOnTheirWay<PickedChatPhoto>(stagedPhotos, {
  keep: (photo) => ({ ...keep(photo) }),
  release: releaseStagedPhoto,
});

/**
 * The photos and videos of a message Frapp closed on, to go up again. The
 * ones not up yet are made ready together, as a pick's are, once the first
 * one starts. A video goes on from the copy made ready for it, when that is
 * still there, and else from the file that was picked.
 */
export async function bringBackPhotos(
  row: OutboxRow,
  requestUploadUrls: RequestUploadUrls,
): Promise<NewStagedPhoto[]> {
  const files = await Promise.all(
    (row.files ?? []).map(async ({ attachment, local }) => {
      const photo = bringBack(local as KeptPhoto);
      const ended: StagedUploadResult | null = attachment
        ? { status: "attached", attachment }
        : await endedBefore(row, photo);
      return { photo, ended, removed: new AbortController() };
    }),
  );
  let uploads: (NewStagedPhoto["upload"] | null)[] | null = null;
  const start = () =>
    (uploads ??= files.map(({ photo, ended, removed }) =>
      // One that is up, or gone, has nothing to make ready.
      ended && ended.status !== "cancelled"
        ? null
        : chatUpload(row.channelId, photo, requestUploadUrls, {
            net: chatNetworkState,
            removed: removed.signal,
            ...(photo.video?.name
              ? {
                  kept: {
                    fileName: photo.asset.fileName,
                    seconds: photo.video.seconds,
                    width: photo.width,
                    height: photo.height,
                  },
                }
              : {}),
          }),
    ));
  return files.map(({ photo, ended, removed }, index) => ({
    ...photo,
    ...(ended ? { ended } : {}),
    upload: async (onProgress, signal, draw) =>
      (await start()[index]?.(onProgress, signal, draw)) ?? {
        status: "cancelled",
      },
    cancel: () => removed.abort(),
  }));
}

/** Whether the phone still has what a photo or video goes up from. */
async function isStillHere(photo: PickedChatPhoto): Promise<boolean> {
  if (photo.video?.name && readyVideoOf(photo.video.name)) return true;
  const file = await FileSystem.getInfoAsync(photo.asset.uri).catch(() => null);
  return file?.exists !== false;
}

/** How a photo that isn't up stands: it can't go up once the phone let it go. */
async function endedBefore(
  row: OutboxRow,
  photo: PickedChatPhoto,
): Promise<StagedUploadResult | null> {
  if (!(await isStillHere(photo))) {
    return {
      status: "refused",
      reason: photo.video ? MESSAGE_WORDS.videoGone : MESSAGE_WORDS.photoGone,
      retryable: false,
    };
  }
  // It had failed already, so it waits for its member's Retry.
  return row.status === "failed" ? { status: "cancelled" } : null;
}
