"use client";

import { useRef, useState } from "react";
import {
  putSignedUpload,
  useActiveChapterId,
  useConfirmAvatar,
  useRemoveAvatar,
  useRequestAvatarUploadUrl,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import {
  acceptAttribute,
  inspectUploadFile,
  MAX_UPLOAD_LABEL,
  readSignedUpload,
} from "@repo/validation";
import { downscaleImage } from "@/lib/downscale-image";
import { type MenuEntry } from "../ui/menu";
import { Symbol } from "@repo/ui/web/symbol";
import { clearFailure, errorToast, toast } from "../ui/toast";

const REFUSED = "photo-change: photo refused";

type PhotoToSend = { file: File; contentType: string };

/** A file as your photo, or null with why not said. */
export function photoToSend(file: File): PhotoToSend | null {
  const inspected = inspectUploadFile("image", file);
  if (inspected.ok) {
    clearFailure(REFUSED);
    return { file, contentType: inspected.contentType };
  }
  errorToast({
    track: REFUSED,
    line:
      inspected.reason === "size"
        ? `${WORDS.photoTooLarge}. Choose an image up to ${MAX_UPLOAD_LABEL}.`
        : `${WORDS.photoWrongType}. Choose a JPG, PNG, GIF or WebP image.`,
  });
  return null;
}

/** Sends your photo, which needs a chapter open to go in. */
export function useSendPhoto() {
  const requestUrl = useRequestAvatarUploadUrl();
  const confirm = useConfirmAvatar();
  return async ({ file, contentType }: PhotoToSend) => {
    const image = await downscaleImage(
      { body: file, filename: file.name, contentType },
      { keepAlpha: false },
    );
    const ticket = await requestUrl.mutateAsync({
      filename: image.filename,
      content_type: image.contentType,
      size_bytes: image.body.size,
    });
    const { signedUrl, storagePath } = readSignedUpload(ticket);
    await putSignedUpload({
      signedUrl,
      body: image.body,
      contentType: image.contentType,
    });
    await confirm.mutateAsync(storagePath);
  };
}

/**
 * Change photo (R15Profile's photo menu): upload, and remove when you have
 * one. The same three wire steps as every signed upload (mint, PUT,
 * confirm), the type and size checked first so a wrong file costs no
 * request, and the image stored at 512 because every face draws it smaller
 * (#2912). The photo lands under the active chapter, the folder a chapter
 * departure purges (#711), so with no chapter there is nowhere to put it.
 */
export function usePhotoChange() {
  const chapterId = useActiveChapterId();
  const send = useSendPhoto();
  const remove = useRemoveAvatar();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const upload = async (file: File) => {
    const photo = photoToSend(file);
    if (!photo) return;
    setBusy(true);
    try {
      await send(photo);
      toast({ line: WORDS.photoUpdated });
    } catch (error) {
      errorToast({ line: failureLine(error, WORDS.photoFailed) });
    } finally {
      setBusy(false);
    }
  };

  const pick = () => {
    if (!chapterId) {
      toast({ line: WORDS.photoNeedsChapter });
      return;
    }
    inputRef.current?.click();
  };

  const drop = () => {
    setBusy(true);
    remove.mutate(undefined, {
      onSuccess: () => toast({ line: WORDS.photoRemoved }),
      onError: (error) =>
        errorToast({ line: failureLine(error, WORDS.photoFailed) }),
      onSettled: () => setBusy(false),
    });
  };

  return {
    busy,
    pick,
    /**
     * Change photo's rows, opened by a press on your photo (Paul,
     * 2026-12-14: the photo's own menu, not a row in the gear): upload, and
     * with a photo, remove, last and red.
     */
    entries: (hasPhoto: boolean): MenuEntry[] => [
      {
        label: WORDS.uploadPhoto,
        icon: <Symbol name="camera" />,
        disabled: busy,
        onSelect: pick,
      },
      ...(hasPhoto
        ? [
            "separator" as const,
            {
              label: WORDS.removePhoto,
              icon: <Symbol name="delete" />,
              danger: true,
              disabled: busy,
              onSelect: drop,
            },
          ]
        : []),
    ],
    input: (
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={acceptAttribute("image")}
        aria-label={WORDS.uploadPhoto}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void upload(file);
        }}
      />
    ),
  };
}

export type PhotoChange = ReturnType<typeof usePhotoChange>;
