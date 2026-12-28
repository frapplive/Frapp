"use client";

import { useEffect, useRef, useState } from "react";
import { type ChapterLogoUpload, useUploadChapterLogo } from "@repo/hooks";
import { CHAPTER_PROFILE_WORDS } from "@repo/hooks/settings-chapter-profile";
import {
  acceptAttribute,
  inspectUploadFile,
  START_WORDS,
} from "@repo/validation";
import { downscaleImage } from "@/lib/downscale-image";
import { clearFailure, errorToast } from "@repo/ui/web/toast";

const REFUSED = "found-page: logo refused";

/**
 * The chapter's logo, picked before there is a chapter: it stays in the
 * browser, since a logo is sent to the chapter a session is in, and `send`
 * sets it once there is one. The web's twin of the phone's `held-logo.ts`.
 */
export function useHeldLogo() {
  const { mutateAsync: upload } = useUploadChapterLogo();
  const input = useRef<HTMLInputElement>(null);
  const [held, setHeld] = useState<{
    logo: ChapterLogoUpload;
    url: string;
  } | null>(null);
  const url = held?.url ?? null;
  useEffect(() => {
    if (!url) return;
    return () => URL.revokeObjectURL(url);
  }, [url]);

  function take(file: File) {
    const inspected = inspectUploadFile("image", file);
    if (!inspected.ok) {
      errorToast({
        line:
          inspected.reason === "size"
            ? CHAPTER_PROFILE_WORDS.logoTooLarge
            : CHAPTER_PROFILE_WORDS.logoWrongType,
        track: REFUSED,
      });
      return;
    }
    clearFailure(REFUSED);
    setHeld({
      logo: {
        body: file,
        filename: file.name,
        contentType: inspected.contentType,
      },
      url: URL.createObjectURL(file),
    });
  }

  return {
    /** The picture in this browser, or null. */
    url,
    pick: () => input.current?.click(),
    /**
     * Never in the way: a logo that fails is said so, and can be set later. The
     * reason is left out, since the pick already refused a file that can't be a
     * logo, and what is left says to try again where nothing can.
     */
    async send() {
      if (!held) return;
      try {
        // Stored at 512, as every surface draws it smaller (#2912).
        await upload(await downscaleImage(held.logo, { keepAlpha: true }));
      } catch {
        errorToast({
          line: START_WORDS.logoFailed,
          track: "found-page: logo failed",
        });
      }
    },
    /** Mounted by the step that offers it. */
    input: (
      <input
        ref={input}
        type="file"
        hidden
        accept={acceptAttribute("image")}
        aria-label={START_WORDS.addLogo}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared, so choosing the same file again still fires.
          event.target.value = "";
          if (file) take(file);
        }}
      />
    ),
  };
}

export type HeldLogo = ReturnType<typeof useHeldLogo>;
