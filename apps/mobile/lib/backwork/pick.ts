import { BACKWORK_UPLOAD_WORDS as W } from "@repo/hooks/backwork-upload";
import type { BackworkTurnedAway } from "@repo/hooks/backwork-batch";
import {
  MAX_BACKWORK_UPLOAD_BYTES,
  MAX_BACKWORK_UPLOAD_LABEL,
  inspectUploadFile,
} from "@repo/validation";
import { pickFailed, pickImages } from "@/lib/chat/attachment-upload";
import {
  PhotoFileError,
  openFilePicker,
  preparePickedFile,
} from "@/lib/more/document-upload";
import { pickedFile, type PhoneFile } from "./device";

/** What was picked, and what Backwork doesn't take of it. */
export type BackworkPick = {
  files: PhoneFile[];
  turnedAway: Omit<BackworkTurnedAway, "id">[];
  /** Why nothing could be picked, or why a photo is missing. */
  failed?: string;
};

const CANT_PICK = "Couldn't open those files";
/** As many as one visit to Photos usually holds of a class's work. */
const MAX_PHOTOS = 50;

/** As many files as are picked from Files. Never rejects. */
export async function pickBackworkFiles(): Promise<BackworkPick> {
  const picked: BackworkPick = { files: [], turnedAway: [] };
  const turnAway = (name: string, why: keyof (typeof W)["turnedAway"]) =>
    picked.turnedAway.push({ name, reason: W.turnedAway[why] });
  try {
    for (const asset of (await openFilePicker("backwork", true)) ?? []) {
      try {
        const { uri, ...file } = await preparePickedFile(asset);
        const seen = inspectUploadFile(
          "backwork",
          file,
          MAX_BACKWORK_UPLOAD_BYTES,
        );
        if (!seen.ok) turnAway(file.name, seen.reason);
        else {
          const { name, size } = file;
          const { contentType } = seen;
          picked.files.push(
            pickedFile({ uri, name, path: name, size, contentType }),
          );
        }
      } catch (error) {
        const { cause } =
          error instanceof PhotoFileError ? error : { cause: error };
        pickFailed(cause);
        turnAway(asset.name, "unreadable");
      }
    }
    return picked;
  } catch (error) {
    return { ...picked, failed: pickFailed(error, CANT_PICK).reason };
  }
}

/** As many photos as are picked, each a page of its own. Never rejects. */
export async function pickBackworkPhotos(): Promise<BackworkPick> {
  const result = await pickImages(
    {
      kind: "document",
      maxBytes: MAX_BACKWORK_UPLOAD_BYTES,
      copy: {
        askAccess: "Frapp needs access to your photos to add them.",
        settingsAccess:
          "Allow photo access for Frapp in Settings to add photos.",
        type: "Backwork from your phone can be JPEG, PNG, GIF or WebP photos.",
        size: `Backwork can be up to ${MAX_BACKWORK_UPLOAD_LABEL}.`,
      },
    },
    MAX_PHOTOS,
  );
  if (result.status === "cancelled") return { files: [], turnedAway: [] };
  if (result.status === "refused") {
    return { files: [], turnedAway: [], failed: result.reason };
  }
  return {
    files: result.images.map(({ uri, filename, contentType, byteSize }) =>
      pickedFile({
        uri,
        name: filename,
        path: filename,
        size: byteSize,
        contentType,
      }),
    ),
    turnedAway: [],
    failed: result.refused ?? undefined,
  };
}
