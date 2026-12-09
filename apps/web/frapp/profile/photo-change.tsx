"use client";

import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import {
  putSignedUpload,
  useActiveChapterId,
  useConfirmAvatar,
  useRemoveAvatar,
  useRequestAvatarUploadUrl,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import {
  acceptAttribute,
  inspectUploadFile,
  MAX_UPLOAD_LABEL,
  readSignedUpload,
} from "@repo/validation";
import { downscaleImage } from "@/lib/downscale-image";
import { type MenuEntry } from "../ui/menu";
import { toast } from "../ui/toast";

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
  const requestUrl = useRequestAvatarUploadUrl();
  const confirm = useConfirmAvatar();
  const remove = useRemoveAvatar();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const upload = async (file: File) => {
    const inspected = inspectUploadFile("image", file);
    if (!inspected.ok) {
      toast({
        line:
          inspected.reason === "size"
            ? `${WORDS.photoTooLarge}. Choose an image up to ${MAX_UPLOAD_LABEL}.`
            : `${WORDS.photoWrongType}. Choose a JPG, PNG, GIF or WebP image.`,
      });
      return;
    }
    setBusy(true);
    try {
      const image = await downscaleImage(
        { body: file, filename: file.name, contentType: inspected.contentType },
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
      toast({ line: WORDS.photoUpdated });
    } catch (error) {
      toast({ line: `${WORDS.photoFailed}. ${errorCopy(error)}` });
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
        toast({ line: `${WORDS.photoFailed}. ${errorCopy(error)}` }),
      onSettled: () => setBusy(false),
    });
  };

  return {
    busy,
    pick,
    /** "..." holds Change photo, a short list of upload and, with a photo, remove. */
    entry: (hasPhoto: boolean): MenuEntry =>
      hasPhoto
        ? {
            label: WORDS.changePhoto,
            icon: <Camera />,
            disabled: busy,
            onSelect: () => undefined,
            submenu: [
              { label: WORDS.uploadPhoto, icon: <Camera />, onSelect: pick },
              {
                label: WORDS.removePhoto,
                icon: <Trash2 />,
                danger: true,
                onSelect: drop,
              },
            ],
          }
        : {
            label: WORDS.changePhoto,
            icon: <Camera />,
            disabled: busy,
            onSelect: pick,
          },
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
