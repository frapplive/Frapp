"use client";

import { FOUNDING_CHAPTER_COUNT } from "@repo/validation";
import { useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import type { LandingCtaSurface } from "../../lib/posthog/events";

const SHARE_TEXT = `Frapp is a chat app for chapters. The first ${FOUNDING_CHAPTER_COUNT} chapters get their first semester free.`;

/**
 * "Share with your exec board" (or, on the Chapters page, "Copy link" to send
 * another chapter): the phone's own share sheet where there is one,
 * otherwise the site's address goes on the clipboard and the button says so.
 */
export function ShareButton({
  surface,
  tall = false,
  refer = false,
}: {
  surface: LandingCtaSurface;
  tall?: boolean;
  /** The Chapters page's "Refer a chapter" card: a quiet "Copy link". */
  refer?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function share() {
    captureLandingCta(refer ? "refer-chapter" : "share-exec-board", surface);
    const url = window.location.origin;
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title: "Frapp", text: SHARE_TEXT, url });
        return;
      } catch (error) {
        // Closing the sheet is the visitor's answer: leave their clipboard be.
        if (error instanceof DOMException && error.name === "AbortError") return;
        // The browser refused the share: fall through to copying.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // No clipboard either; nothing more to do from here.
    }
  }

  if (refer) {
    return (
      <button type="button" className={copied ? "pb yes" : "pb gh"} onClick={share} aria-live="polite">
        <span className={copied ? "pw off" : "pw"}>Copy link</span>
        <span className={copied ? "pw" : "pw off"}>Copied</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      className={["shr", tall ? "tall" : "", copied ? "ok" : ""].filter(Boolean).join(" ")}
      onClick={share}
      aria-live="polite"
    >
      {copied ? "Copied" : "Share with your exec board"}
    </button>
  );
}
