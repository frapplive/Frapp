"use client";

import {
  MAX_UPLOAD_LABEL,
  TASK_PHOTOS_MAX,
  inspectUploadFile,
  readSignedUpload,
} from "@repo/validation";
import { MemberFacingError } from "./error-copy";
import { putSignedUpload } from "./put-signed-upload";
import { useRequestTaskPhotoUploadUrl } from "./use-tasks";

/**
 * Task photos from a browser (#4565, #4635; `spec/behavior/tasks.md`
 * § Photos): what may be picked, and the upload that turns picked files into
 * the `storage_path`s a task write carries. Today's task form and the new
 * task page (`apps/web/frapp/tasks/`) both upload through it. The phone's
 * twin is `apps/mobile/lib/tasks/task-photos.ts`, whose words these match.
 */

/** What a task photo may be, said under a refused pick. */
export const TASK_PHOTO_HINT = `JPEG, PNG, GIF or WebP photos, up to ${MAX_UPLOAD_LABEL} each.`;

/** Why a picked file can't be a task photo, or null when it can. */
export function taskPhotoProblem(file: File): string | null {
  const inspected = inspectUploadFile("task_photo", file);
  if (inspected.ok) return null;
  return inspected.reason === "size"
    ? `That photo is over ${MAX_UPLOAD_LABEL}.`
    : "Use a JPEG, PNG, GIF or WebP photo.";
}

/** The first problem with a set of picked photos, or null. */
export function taskPhotosProblem(
  files: readonly File[],
  max = TASK_PHOTOS_MAX,
): string | null {
  if (files.length > max) return `Up to ${TASK_PHOTOS_MAX} photos.`;
  for (const file of files) {
    const problem = taskPhotoProblem(file);
    if (problem) return problem;
  }
  return null;
}

/**
 * Upload photos and resolve their `storage_path`s, in order. Rejects with a
 * sentence to show when a file is refused or an upload fails.
 */
export function useUploadTaskPhotos() {
  const requestUrl = useRequestTaskPhotoUploadUrl();
  return async (files: readonly File[]): Promise<string[]> => {
    const paths: string[] = [];
    for (const file of files) {
      const inspected = inspectUploadFile("task_photo", file);
      if (!inspected.ok) {
        throw new MemberFacingError(taskPhotoProblem(file) ?? TASK_PHOTO_HINT);
      }
      const signed = await requestUrl.mutateAsync({
        filename: file.name,
        content_type: inspected.contentType,
        size_bytes: file.size,
      });
      const { signedUrl, storagePath } = readSignedUpload(signed);
      await putSignedUpload({
        signedUrl,
        body: file,
        contentType: inspected.contentType,
        upsert: true,
        describeRejection: () => `The photo didn't upload. ${TASK_PHOTO_HINT}`,
      });
      paths.push(storagePath);
    }
    return paths;
  };
}
