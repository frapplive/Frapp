"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  putSignedUpload,
  useCheckBackworkDraft,
  useFetchBackworkDraftFileUrl,
  useRequestBackworkUploadUrl,
  type BackworkDraft,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { errorToast } from "@repo/ui/web/toast";
import { toastLine } from "@repo/validation";
import { sha256Hex } from "@/lib/bulk-upload/hash";
import { countBoxes, type BoxesByPage } from "./geometry";
import type { PagePreview } from "./pdf";
import { draftLabel } from "./drafts";
import { flattenWithinCap, flattenedFileName, storePdf } from "./finish";

type Loaded =
  | { status: "loading" }
  | { status: "failed"; message: string }
  | { status: "ready"; doc: PDFDocumentProxy };

/**
 * "Check pages" for a draft saved by "Save all the rest" (#5252), as both
 * trees draw it: the stored file opened in the box editor, and "Looks
 * right", which marks the draft checked, or with a box added flattens the
 * file again on this device and swaps the new copy in
 * (`spec/behavior/backwork.md` § Drafts and the Review Table).
 */
export function useCheckPages({
  draft,
  saving,
  onSaving,
  onDone,
}: {
  draft: BackworkDraft;
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onDone: () => void;
}) {
  const fetchFileUrl = useFetchBackworkDraftFileUrl();
  const requestUpload = useRequestBackworkUploadUrl();
  const check = useCheckBackworkDraft();
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [boxes, setBoxes] = useState<BoxesByPage>({});
  const previews = useRef(new Map<number, Promise<PagePreview>>());

  useEffect(() => {
    const abort = new AbortController();
    let doc: PDFDocumentProxy | null = null;
    const pdf = import("@/lib/backwork-bulk/pdf");
    void (async () => {
      try {
        const url = await fetchFileUrl(draft.id, abort.signal);
        const response = await fetch(url, { signal: abort.signal });
        if (!response.ok)
          throw new Error(`Download failed (${response.status})`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        const { loadPdf, destroyPdf } = await pdf;
        doc = await loadPdf(bytes);
        if (abort.signal.aborted) {
          void destroyPdf(doc);
          return;
        }
        setLoaded({ status: "ready", doc });
      } catch (error) {
        if (abort.signal.aborted) return;
        setLoaded({
          status: "failed",
          message: errorCopy(
            error,
            "Couldn't open this draft's file. Close this and try again.",
          ),
        });
      }
    })();
    const shown = previews.current;
    return () => {
      abort.abort();
      for (const preview of shown.values()) {
        preview.then((p) => URL.revokeObjectURL(p.url)).catch(() => undefined);
      }
      shown.clear();
      if (doc) {
        const opened = doc;
        void pdf.then(({ destroyPdf }) => destroyPdf(opened));
      }
    };
  }, [draft.id, fetchFileUrl]);

  const doc = loaded.status === "ready" ? loaded.doc : null;
  const loadPreview = useCallback(
    async (page: number) => {
      if (!doc) throw new Error("Not loaded yet.");
      let preview = previews.current.get(page);
      if (!preview) {
        const { renderPagePreview } = await import("@/lib/backwork-bulk/pdf");
        const rendering = renderPagePreview(doc, page);
        previews.current.set(page, rendering);
        // A failed render isn't kept, so coming back to the page tries again.
        rendering.catch(() => {
          if (previews.current.get(page) === rendering)
            previews.current.delete(page);
        });
        preview = rendering;
      }
      return preview;
    },
    [doc],
  );

  const added = countBoxes(boxes);

  async function looksRight() {
    if (!doc || saving) return;
    onSaving(true);
    try {
      if (added === 0) {
        await check.mutateAsync({ id: draft.id });
      } else {
        const { flattenPdf } = await import("@/lib/backwork-bulk/pdf");
        const body = await flattenWithinCap(doc, boxes, flattenPdf);
        const storagePath = await storePdf(
          body,
          flattenedFileName(draftLabel(draft)),
          {
            requestUpload: (request) => requestUpload.mutateAsync(request),
            put: ({ signedUrl, body: blob, signal }) =>
              putSignedUpload({
                signedUrl,
                body: blob,
                signal,
                contentType: "application/pdf",
                upsert: true,
                describeRejection: () => "The file didn't upload.",
              }),
          },
        );
        await check.mutateAsync({
          id: draft.id,
          replacement: {
            storage_path: storagePath,
            file_hash: await sha256Hex(body),
          },
        });
      }
      onSaving(false);
      onDone();
    } catch (error) {
      errorToast({
        line: toastLine(
          "Couldn't save the check",
          errorCopy(error, "Nothing changed."),
        ),
        track: "Couldn't save the check",
      });
      onSaving(false);
    }
  }

  return { loaded, boxes, setBoxes, loadPreview, added, looksRight, doc };
}
