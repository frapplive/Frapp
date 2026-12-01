/** The signed-URL PUT: `useUploadSignedUrl().mutateAsync`. */
export type PutSignedFile = (input: {
  signedUrl: string;
  file: File;
  contentType: string;
}) => Promise<unknown>;

/**
 * PUTs a photo's original and, when the ticket carries a preview URL and the
 * browser made a smaller copy (`describeChatPhoto`), that JPEG copy beside it,
 * both at once. Chat and album uploads share it.
 *
 * Resolves to the copy's storage path, or `null` when there was no copy or
 * its PUT failed: a failed copy costs only the copy, and readers draw the
 * original. Rejects when the original fails.
 */
export async function putPhotoWithPreview({
  put,
  signedUrl,
  file,
  contentType,
  previewTicket,
  preview,
}: {
  put: PutSignedFile;
  signedUrl: string;
  file: File;
  contentType: string;
  previewTicket: { signedUrl: string; storagePath: string } | null;
  preview: Blob | null | undefined;
}): Promise<string | null> {
  const [, previewStoragePath] = await Promise.all([
    put({ signedUrl, file, contentType }),
    previewTicket && preview
      ? put({
          signedUrl: previewTicket.signedUrl,
          file: new File([preview], "preview.jpg", { type: "image/jpeg" }),
          contentType: "image/jpeg",
        }).then(
          () => previewTicket.storagePath,
          () => null,
        )
      : null,
  ]);
  return previewStoragePath;
}
