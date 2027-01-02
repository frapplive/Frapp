import * as FileSystem from "expo-file-system/legacy";
import type { OutboxRow } from "@repo/chat-core/adapters";
import { filesOnTheirWay } from "@repo/chat-core/sending-files";
import type { StagedUploadResult } from "@repo/chat-core/staged-uploads";
import { MESSAGE_WORDS } from "@repo/validation";
import { chatNetworkState } from "./chat-network-state";
import {
  type PickedChatPhoto,
  type RequestUploadUrls,
  uploadChatPick,
} from "./attachment-upload";
import { type NewStagedPhoto, stagedPhotos } from "./staged-photos";

/** A photo of a message whose photos aren't all up, as the outbox keeps it. */
type KeptPhoto = Pick<
  PickedChatPhoto["asset"],
  "uri" | "fileName" | "mimeType" | "width" | "height" | "fileSize" | "takenAt"
>;

/**
 * Stands for the phone's cache folder in a kept photo's address. iOS moves the
 * folder when the app is updated, and the photos in it move with it.
 */
const CACHE = "cache:/";

function keep({ asset }: PickedChatPhoto): KeptPhoto {
  const { uri, fileName, mimeType, width, height, fileSize, takenAt } = asset;
  const folder = FileSystem.cacheDirectory;
  return {
    uri:
      folder && uri.startsWith(folder) ? CACHE + uri.slice(folder.length) : uri,
    fileName,
    mimeType,
    width,
    height,
    fileSize,
    takenAt,
  };
}

function bringBack(kept: KeptPhoto): PickedChatPhoto {
  const uri = kept.uri.startsWith(CACHE)
    ? (FileSystem.cacheDirectory ?? "") + kept.uri.slice(CACHE.length)
    : kept.uri;
  return {
    previewUri: uri,
    width: kept.width > 0 ? kept.width : null,
    height: kept.height > 0 ? kept.height : null,
    asset: { ...kept, uri },
  };
}

/** The messages sent while their photos were still going up (#9543). */
export const sendingPhotos = filesOnTheirWay<PickedChatPhoto>(stagedPhotos, {
  keep: (photo) => ({ ...keep(photo) }),
});

/**
 * The photos of a message Frapp closed on, to go up again. The ones not up yet
 * ask for their links together, as a pick does, once the first one starts.
 */
export async function bringBackPhotos(
  row: OutboxRow,
  requestUploadUrls: RequestUploadUrls,
): Promise<NewStagedPhoto[]> {
  const files = (row.files ?? []).map(({ attachment, local }) => ({
    attachment,
    photo: bringBack(local as KeptPhoto),
  }));
  const left = files.filter(({ attachment }) => !attachment);
  const removed = left.map(() => new AbortController());
  let uploads: ReturnType<typeof uploadChatPick> | null = null;
  const upload =
    (index: number): NewStagedPhoto["upload"] =>
    (onProgress, signal) => {
      uploads ??= uploadChatPick(
        row.channelId,
        left.map(({ photo }) => photo),
        requestUploadUrls,
        {
          net: chatNetworkState,
          removed: removed.map(({ signal }) => signal),
        },
      );
      return uploads[index]!(onProgress, signal);
    };
  return Promise.all(
    files.map(async (file) => {
      const index = left.indexOf(file);
      const ended = file.attachment
        ? ({ status: "attached", attachment: file.attachment } as const)
        : await endedBefore(row, file.photo);
      return {
        ...file.photo,
        ...(ended ? { ended } : {}),
        upload: upload(index),
        cancel: () => removed[index]?.abort(),
      };
    }),
  );
}

/** How a photo that isn't up stands: it can't go up once the phone let it go. */
async function endedBefore(
  row: OutboxRow,
  photo: PickedChatPhoto,
): Promise<StagedUploadResult | null> {
  const file = await FileSystem.getInfoAsync(photo.previewUri).catch(
    () => null,
  );
  if (file?.exists === false) {
    return {
      status: "refused",
      reason: MESSAGE_WORDS.photoGone,
      retryable: false,
    };
  }
  // It had failed already, so it waits for its member's Retry.
  return row.status === "failed" ? { status: "cancelled" } : null;
}
