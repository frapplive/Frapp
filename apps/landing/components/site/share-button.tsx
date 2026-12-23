"use client";

import { Share } from "lucide-react";
import { useState } from "react";
import { captureLandingCta, captureShareEnded } from "../../lib/posthog/client";
import type {
  LandingCtaSurface,
  LandingShareResult,
} from "../../lib/posthog/events";
import { PRICE_LINE } from "../../lib/site";
import styles from "./button.module.css";

const SHARE_TEXT = `Frapp is a chat app for chapters. ${PRICE_LINE}.`;
const SAID_FOR_MS = 2_000;

/** The phone's own share sheet where there is one, otherwise the clipboard. */
async function shareSite(): Promise<LandingShareResult> {
  const url = window.location.origin;
  if (
    typeof navigator.share === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  ) {
    try {
      await navigator.share({ title: "Frapp", text: SHARE_TEXT, url });
      return "shared";
    } catch (error) {
      // Closing the sheet is the visitor's answer: leave their clipboard be.
      if (error instanceof DOMException && error.name === "AbortError")
        return "closed";
      // The browser refused the share: fall through to copying.
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return "failed";
  }
}

/**
 * "Share with your exec board" (or, on the Chapters page, "Copy link" to send
 * another chapter). The button says so when the address was copied, and when
 * it couldn't be.
 */
export function ShareButton({
  surface,
  refer = false,
}: {
  surface: LandingCtaSurface;
  /** The Chapters page's "Refer a chapter" card: a smaller "Copy link". */
  refer?: boolean;
}) {
  const [said, setSaid] = useState<string | null>(null);

  async function share() {
    captureLandingCta(refer ? "refer-chapter" : "share-exec-board", surface);
    const result = await shareSite();
    captureShareEnded(result, surface);
    if (result !== "copied" && result !== "failed") return;
    setSaid(result === "copied" ? "Link copied" : "Couldn't copy it");
    window.setTimeout(() => setSaid(null), SAID_FOR_MS);
  }

  return (
    <button
      type="button"
      className={[styles.button, styles.outlined, refer ? styles.small : ""]
        .filter(Boolean)
        .join(" ")}
      onClick={share}
    >
      <Share size={refer ? 17 : 21} strokeWidth={1.75} aria-hidden="true" />
      <span className={styles.swap}>
        <span aria-hidden={said ? true : undefined}>
          {refer ? "Copy link" : "Share with your exec board"}
        </span>
        <span role="status">{said}</span>
      </span>
    </button>
  );
}
