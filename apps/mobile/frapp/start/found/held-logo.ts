import { useState } from "react";
import {
  useConfirmChapterLogo,
  useRequestChapterLogoUploadUrl,
} from "@repo/hooks";
import { START_WORDS } from "@repo/validation";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import {
  pickChapterLogo,
  setPickedChapterLogo,
} from "@/lib/onboarding/chapter-wizard/chapter-logo";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { errorToast } from "@repo/ui/phone/toast";

/**
 * The chapter's logo, picked before there is a chapter: it stays on the phone,
 * since a logo is sent to the chapter a session is in, and `send` sets it once
 * there is one.
 */
export function useHeldLogo() {
  const requestUrl = useRequestChapterLogoUploadUrl();
  const confirm = useConfirmChapterLogo();
  const [picking, setPicking] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  useFailureToast(refused, { track: "found-flow: logo refused" });
  const [held, setHeld] = useState<PickedImage | null>(null);

  return {
    picking,
    /** The picture on this phone, or null. */
    uri: held?.uri ?? null,
    async pick() {
      if (picking) return;
      setPicking(true);
      setRefused(null);
      const result = await pickChapterLogo();
      if (result.status === "picked") setHeld(result.image);
      else if (result.status === "refused") setRefused(result.reason);
      setPicking(false);
    },
    /**
     * Never in the way: a logo that fails is said so, and can be set later. The
     * reason is left out, since the pick already refused a picture that can't
     * be a logo, and what is left says to try again where nothing can.
     */
    async send() {
      if (!held) return;
      const result = await setPickedChapterLogo(held, {
        requestUploadUrl: requestUrl.mutateAsync,
        confirm: confirm.mutateAsync,
      });
      if (result.status === "refused") {
        errorToast({
          line: START_WORDS.logoFailed,
          track: "found-flow: logo failed",
        });
      }
    },
  };
}

export type HeldLogo = ReturnType<typeof useHeldLogo>;
