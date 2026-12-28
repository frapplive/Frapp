import { useState } from "react";
import {
  useActiveChapterId,
  useConfirmAvatar,
  useRemoveAvatar,
  useRequestAvatarUploadUrl,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { pickAndSetProfilePhoto } from "@/lib/more/profile-photo";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { toastLine } from "@repo/validation";
import { errorToast, toast } from "@repo/ui/phone/toast";

/**
 * Change photo and Remove photo, the phone's form of web's
 * `frapp/profile/photo-change.tsx`: the pick, the crop to a square, the
 * upload and the confirm are `pickAndSetProfilePhoto`.
 */
export function usePhotoChange() {
  const chapterId = useActiveChapterId();
  const requestUrl = useRequestAvatarUploadUrl();
  const confirm = useConfirmAvatar();
  const remove = useRemoveAvatar();
  const [busy, setBusy] = useState(false);
  const pick = (source: "library" | "camera") => {
    if (!chapterId) {
      toast({ line: WORDS.photoNeedsChapter });
      return;
    }
    setBusy(true);
    void pickAndSetProfilePhoto(
      {
        requestUploadUrl: (body) => requestUrl.mutateAsync(body),
        confirm: (path) => confirm.mutateAsync(path),
      },
      source,
    ).then((result) => {
      setBusy(false);
      if (result.status === "updated") toast({ line: WORDS.photoUpdated });
      if (result.status === "refused")
        errorToast({
          line: toastLine(WORDS.photoFailed, result.reason),
          track: "photo-change: toast line",
        });
    });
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
  /** What a press on your photo opens: take one, choose one, or remove it. */
  const entries = (hasPhoto: boolean): MenuEntry[] => [
    {
      label: WORDS.takePhoto,
      icon: "camera",
      disabled: busy,
      onSelect: () => pick("camera"),
    },
    {
      label: WORDS.choosePhoto,
      icon: "photo",
      disabled: busy,
      onSelect: () => pick("library"),
    },
    // Destroys something: red, and last (the menu's rule).
    ...(hasPhoto
      ? [
          "separator" as const,
          {
            label: WORDS.removePhoto,
            icon: "delete" as const,
            danger: true,
            disabled: busy,
            onSelect: drop,
          },
        ]
      : []),
  ];
  return { entries };
}
