import { useEffect, useRef } from "react";
import { captureUiEvent } from "@repo/observability/identified-posthog";

/** Where a file was opened from. */
export type FileFrom = "documents" | "backwork" | "event" | "chat";

export interface OpeningRecord {
  /** What kind of file it is, by its extension, once that is known. */
  typed: (extension: string | undefined) => void;
  /** How large the file is, once that is known. */
  sized: (bytes: number) => void;
  /** It is on screen, or in the share sheet. */
  shown: () => void;
  /** It couldn't be opened, or, once it was showing, its rest couldn't. */
  failed: (code: string) => void;
  /** The member went on; nothing to say once it was showing. */
  left: () => void;
}

/**
 * Records how opening one file went (`file-opened`, #9236). On 2026-12-26 a
 * member gave up twice on a PDF that wouldn't come, and tapped other files
 * eleven times with nothing to see, and only the PDF left a trace.
 */
export function recordOpening(
  facts: { way: "viewer" | "share"; from: FileFrom; type?: string },
  now: () => number = Date.now,
): OpeningRecord {
  const openedAt = now();
  let type = facts.type;
  let mb: number | undefined;
  let ended: "shown" | "over" | null = null;
  const record = (outcome: string, code?: string) =>
    captureUiEvent("file-opened", {
      ...facts,
      type,
      outcome,
      mb,
      ms: Math.max(0, now() - openedAt),
      code: code === undefined ? undefined : codeWord(code),
    });
  return {
    typed(extension) {
      type = extension;
    },
    sized(bytes) {
      mb = Math.round((bytes / (1024 * 1024)) * 10) / 10;
    },
    shown() {
      if (ended) return;
      ended = "shown";
      record("shown");
    },
    failed(code) {
      if (ended === "over") return;
      record(ended === "shown" ? "lost" : "failed", code);
      ended = "over";
    },
    left() {
      if (ended) return;
      ended = "over";
      record("left");
    },
  };
}

/**
 * Records a file whose viewer never opened, because its link didn't come or
 * the member left first. Once the link is `here`, the viewer's own record says
 * the rest.
 */
export function useLinkRecord(
  link: "coming" | "failed" | "here",
  { from, type }: { from: FileFrom; type?: string },
): void {
  const waiting = useRef<OpeningRecord | null>(null);
  useEffect(() => {
    if (link === "here") {
      waiting.current = null;
      return;
    }
    waiting.current ??= recordOpening({ way: "viewer", from, type });
    if (link === "failed") waiting.current.failed("link");
  }, [link, from, type]);
  useEffect(() => () => waiting.current?.left(), []);
}

/** A code as one word. A sentence from a library could hold anything. */
function codeWord(code: string): string {
  return /^[A-Za-z][\w-]{0,39}$/.test(code) ? code : "other";
}
