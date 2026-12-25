"use client";

import { Share } from "lucide-react";
import { useState } from "react";
import { captureLandingCta, captureShareEnded } from "../../lib/posthog/client";
import type {
  LandingCta,
  LandingCtaSurface,
  LandingShareResult,
} from "../../lib/posthog/events";
import { PRICE_LINE } from "../../lib/site";
import styles from "./button.module.css";

const SHARE_TEXT = `Frapp is a chat app for chapters. ${PRICE_LINE}.`;
const SAID_FOR_MS = 2_000;

type SentTo = { cta: LandingCta; label: string; text?: string };

/** Who it's sent to, which is what the button says, and what goes with the link. */
const SENT_TO = {
  "exec-board": {
    cta: "share-exec-board",
    label: "Share with your exec board",
  },
  treasurer: { cta: "share-treasurer", label: "Send it to your treasurer" },
  council: {
    cta: "share-council",
    label: "Send it to your council",
    text: "Frapp gives your council one sign-up list for recruitment.",
  },
  /** The Chapters page's "Refer a chapter" card, whose button is smaller. */
  "another-chapter": { cta: "refer-chapter", label: "Copy link" },
} satisfies Record<string, SentTo>;

/** The phone's own share sheet where there is one, otherwise the clipboard. */
async function share(path: string, text: string): Promise<LandingShareResult> {
  const url = window.location.origin + path;
  if (
    typeof navigator.share === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  ) {
    try {
      await navigator.share({ title: "Frapp", text, url });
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
 * Sends the site, or one page of it (`path`), to somebody else. The button
 * says so when the address was copied, and when it couldn't be.
 */
export function ShareButton({
  surface,
  to = "exec-board",
  path = "",
}: {
  surface: LandingCtaSurface;
  to?: keyof typeof SENT_TO;
  path?: string;
}) {
  const [said, setSaid] = useState<string | null>(null);
  const { cta, label, text = SHARE_TEXT }: SentTo = SENT_TO[to];
  const small = to === "another-chapter";

  async function send() {
    captureLandingCta(cta, surface);
    const result = await share(path, text);
    captureShareEnded(result, surface);
    if (result !== "copied" && result !== "failed") return;
    setSaid(result === "copied" ? "Link copied" : "Couldn't copy it");
    window.setTimeout(() => setSaid(null), SAID_FOR_MS);
  }

  return (
    <button
      type="button"
      className={[styles.button, styles.outlined, small ? styles.small : ""]
        .filter(Boolean)
        .join(" ")}
      onClick={send}
    >
      <Share size={small ? 17 : 21} strokeWidth={1.75} aria-hidden="true" />
      <span className={styles.swap}>
        <span aria-hidden={said ? true : undefined}>{label}</span>
        <span role="status">{said}</span>
      </span>
    </button>
  );
}
