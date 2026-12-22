"use client";

import { useState, type ReactNode } from "react";
import { useFounderChapterLink } from "@repo/hooks";
import { foundingShareText } from "@repo/hooks/founding";
import { FOUND_WORDS } from "@repo/validation";
import { joinUrlFor } from "../../directory/my-link";
import { Button } from "../../ui/button";
import { copyText } from "../../ui/copy";
import { Dialog } from "../../ui/dialog";
import { useFailureToast } from "../../ui/failure-toast";
import { Field, TextField } from "../../ui/field";

/**
 * The founder's own copy of the chapter link as an address
 * (`useFounderChapterLink`, shared with the phone). An address that can't be
 * built (a public `http:` origin) reads as failed, never a crash.
 */
export function useFoundingLink(enabled: boolean): {
  url: string | null;
  state: "ready" | "waiting" | "failed";
} {
  const link = useFounderChapterLink(enabled);
  if (!link.token) return { url: null, state: link.state };
  const url = joinUrlFor(link.token);
  return url ? { url, state: "ready" } : { url: null, state: "failed" };
}

/**
 * Bring them in (`mf3`): over the dimmed house, a preview of the link as a
 * group chat shows it (the house, "<Founder> saved you a seat at
 * <chapter>"), the message already written, and Share the link: the
 * device's own share sheet where the browser has one, else the message and
 * link copied. More ways to share copies the link alone. Sharing, or
 * closing the sheet, goes on to the rooms lighting.
 */
export function ShareSheet({
  open,
  founderName,
  chapterName,
  preview,
  link,
  onDone,
}: {
  open: boolean;
  founderName: string | null;
  chapterName: string;
  /** The small house the preview card shows, at the width it gives. */
  preview: (width: number) => ReactNode;
  link: ReturnType<typeof useFoundingLink>;
  onDone: () => void;
}) {
  const [message, setMessage] = useState<string>(FOUND_WORDS.message);
  const [sharing, setSharing] = useState(false);
  const linkLine =
    link.state === "failed"
      ? FOUND_WORDS.linkFailed
      : link.state === "waiting"
        ? FOUND_WORDS.noLink
        : null;

  // The buttons stay grey, with the same words, once it is closed.
  useFailureToast(
    open && link.state === "failed" ? FOUND_WORDS.linkFailed : null,
    { track: "share-sheet: link failed" },
  );

  const share = async () => {
    if (!link.url) return;
    const text = foundingShareText(message, link.url);
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function"
    ) {
      setSharing(true);
      try {
        await navigator.share({ text });
        onDone();
      } catch (error) {
        // Closing the device's sheet is no failure: the founder is still here.
        if (!(error instanceof Error && error.name === "AbortError")) {
          copyText(text, FOUND_WORDS.copied, "Copy chapter link");
          onDone();
        }
      } finally {
        setSharing(false);
      }
      return;
    }
    copyText(text, FOUND_WORDS.copied, "Copy chapter link");
    onDone();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onDone();
      }}
      size="wide"
      title={FOUND_WORDS.shareTitle}
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        <figure className="fr:m-0 fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-pane">
          <div className="fr:flex fr:justify-center fr:overflow-hidden fr:bg-ground fr:pt-4">
            {preview(240)}
          </div>
          <figcaption className="fr:flex fr:flex-col fr:gap-0.5 fr:p-3">
            <span className="fr:text-label fr:font-semibold fr:text-text">
              {FOUND_WORDS.previewTitle(founderName, chapterName)}
            </span>
            <span className="fr:text-meta fr:text-text-muted">
              {FOUND_WORDS.previewLine}
            </span>
          </figcaption>
        </figure>
        <Field label={FOUND_WORDS.messageLabel}>
          <TextField
            size="base"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </Field>
        <div className="fr:flex fr:flex-col fr:gap-2">
          <Button
            variant="main"
            className="fr:w-full"
            unmet={link.url ? null : linkLine}
            pending={sharing}
            onClick={() => void share()}
          >
            {FOUND_WORDS.share}
          </Button>
          <Button
            className="fr:w-full"
            unmet={link.url ? null : linkLine}
            onClick={() => {
              if (!link.url) return;
              copyText(link.url, FOUND_WORDS.copied, "Copy chapter link");
              onDone();
            }}
          >
            {FOUND_WORDS.moreWays}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
