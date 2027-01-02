import { useCallback, useEffect, useRef } from "react";
import { captureUiEvent } from "@repo/observability/identified-posthog";

/** Where a file was opened from; `link` is any other link to it. */
const FILE_FROM = [
  "documents",
  "backwork",
  "event",
  "chat",
  "find",
  "hours",
  "ask",
  "service",
  "link",
] as const;
export type FileFrom = (typeof FILE_FROM)[number];

/** What the phone viewer's address says of that (`resourceFilePath`). */
export function fileFrom(param: string | null): FileFrom {
  return FILE_FROM.find((from) => from === param) ?? "link";
}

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
  {
    since,
    ...facts
  }: {
    way: "viewer" | "share";
    from: FileFrom;
    type?: string;
    /** When it was asked for, where the wait began before this. */
    since?: number;
  },
  now: () => number = Date.now,
): OpeningRecord {
  const openedAt = since ?? now();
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
 * Records a file whose viewer never opened, because its link didn't come, it
 * has no copy to draw or the member left first. Once the link is `here`, the viewer's own record says
 * the rest. What it returns gives that record when the wait for this link
 * began, once: a viewer started again over the same link waited for nothing.
 */
export function useLinkRecord(
  link: "coming" | "failed" | "no-copy" | "here",
  { from, type }: { from: FileFrom; type?: string },
): () => number | undefined {
  const askedAt = useRef<number | undefined>(undefined);
  const waiting = useRef<OpeningRecord | null>(null);
  const latest = useRef(type);
  useEffect(() => {
    latest.current = type;
  }, [type]);
  useEffect(() => {
    if (link === "here") {
      waiting.current = null;
      return;
    }
    // Each Try again is an opening of its own, as it is once the link is here.
    if (link === "coming" || !waiting.current) {
      askedAt.current = Date.now();
      waiting.current = recordOpening({ way: "viewer", from });
    }
    waiting.current.typed(latest.current);
    if (link === "failed") waiting.current.failed("link");
    if (link === "no-copy") waiting.current.failed("no-copy");
  }, [link, from]);
  useEffect(() => () => waiting.current?.left(), []);
  return useCallback(() => {
    const at = askedAt.current;
    askedAt.current = undefined;
    return at;
  }, []);
}

/** A code as one word. A sentence from a library could hold anything. */
function codeWord(code: string): string {
  return /^[A-Za-z][\w-]{0,39}$/.test(code) ? code : "other";
}
