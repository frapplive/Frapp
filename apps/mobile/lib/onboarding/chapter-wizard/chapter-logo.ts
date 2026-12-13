import { MAX_UPLOAD_LABEL } from "@repo/validation";
import {
  pickImage,
  pickUploadAndConfirmImage,
  uploadFailureReason,
  uploadPickedImage,
  type ConfirmedImageResult,
  type ImagePickOptions,
  type ImagePickResult,
  type PickedImage,
} from "@/lib/chat/attachment-upload";

/**
 * Pick an image and make it the chapter's logo, from chapter setup's live
 * step (#3351). The same three wire steps as web's Settings → Chapter card
 * (`useUploadChapterLogo`): mint a signed URL, PUT the bytes, confirm the path.
 * The flow is `pickUploadAndConfirmImage`, the profile photo's too; its PUT is
 * `FileSystem.uploadAsync`, because a `file://` URI is not a DOM `Blob`.
 *
 * It runs after the chapter exists, because the routes act on the active
 * chapter. The crop is square: every surface draws the mark in a square tile.
 * It never throws; a failure comes back as a sentence for the screen to show,
 * the API's own words when it refused (`uploadFailureReason`).
 */

export interface ChapterLogoMutations {
  requestUploadUrl: (body: {
    filename: string;
    content_type: string;
  }) => Promise<unknown>;
  confirm: (storagePath: string) => Promise<unknown>;
}

export type ChapterLogoResult = ConfirmedImageResult;

export const LOGO_TYPE_REFUSAL = "Logos can be JPEG, PNG, GIF or WebP.";
export const LOGO_SIZE_REFUSAL = `Logos can be up to ${MAX_UPLOAD_LABEL}.`;

/** The pick a logo is: square, shrunk as a logo, in the logo's words. */
const LOGO_PICK: ImagePickOptions = {
  kind: "image",
  cropSquare: true,
  avatar: "logo",
  copy: {
    askAccess: "Frapp needs access to your photos to add a logo.",
    settingsAccess: "Allow photo access for Frapp in Settings to add a logo.",
    type: LOGO_TYPE_REFUSAL,
    size: LOGO_SIZE_REFUSAL,
  },
};

/**
 * The pipeline sends `size_bytes`, which the logo route forbids, so only the
 * two fields it declares go through.
 */
function logoUploadUrl(mutations: ChapterLogoMutations) {
  return ({
    filename,
    content_type,
  }: {
    filename: string;
    content_type: string;
  }) => mutations.requestUploadUrl({ filename, content_type });
}

/** See the module header. Never rejects. */
export async function pickAndSetChapterLogo(
  mutations: ChapterLogoMutations,
): Promise<ChapterLogoResult> {
  return pickUploadAndConfirmImage({
    ...LOGO_PICK,
    requestUploadUrl: logoUploadUrl(mutations),
    confirm: mutations.confirm,
  });
}

/**
 * Only the pick, for a logo chosen before its chapter exists (the new
 * Frapp's founding, Cutover 4.4, #6562): the image stays on the device until
 * {@link setPickedChapterLogo} sends it, once the chapter is open and active.
 * Never rejects.
 */
export function pickChapterLogo(): Promise<ImagePickResult> {
  return pickImage(LOGO_PICK);
}

/**
 * Upload a logo picked earlier ({@link pickChapterLogo}) and make it the
 * active chapter's. Never rejects; a failure is a sentence, as above.
 */
export async function setPickedChapterLogo(
  image: PickedImage,
  mutations: ChapterLogoMutations,
): Promise<ChapterLogoResult> {
  const uploaded = await uploadPickedImage(image, logoUploadUrl(mutations));
  if (uploaded.status !== "uploaded") return uploaded;
  try {
    await mutations.confirm(uploaded.image.storagePath);
    return { status: "updated" };
  } catch (err) {
    return { status: "refused", reason: uploadFailureReason(err) };
  }
}
