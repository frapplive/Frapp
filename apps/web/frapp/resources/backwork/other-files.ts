"use client";

import { useLayoutEffect, useRef, useState } from "react";
import {
  BACKWORK_UPLOAD_WORDS as W,
  putSignedUpload,
  useConfirmBackworkUpload,
  useRequestBackworkUploadUrl,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  MAX_BACKWORK_UPLOAD_BYTES,
  MAX_BACKWORK_UPLOAD_LABEL,
  inspectUploadFile,
  readSignedUpload,
} from "@repo/validation";
import { EMPTY_FIELDS } from "@/lib/backwork-bulk/fields";
import { confirmFields } from "@/lib/backwork-bulk/finish";
import {
  isPdfFile,
  type CollectedFiles,
} from "@/lib/bulk-upload/collect-files";
import { sha256Hex } from "@/lib/bulk-upload/hash";

/** A file that isn't a PDF, on its way to being a draft. */
export type OtherFile = {
  id: string;
  file: File;
  state: "uploading" | "failed";
  /** Why it didn't save, in the API's or the check's words. */
  reason: string | null;
  /** False for one the type or size check refused: sending it again would fail again. */
  retryable: boolean;
};

let nextId = 0;

/**
 * Backwork's files that aren't PDFs (#7835): a Word file or a photo of an
 * exam. Only a PDF can be boxed and flattened in the browser, so these are
 * saved as they are, straight away, each as a draft only the uploader sees
 * with no details yet. The draft then joins the list like any other, is
 * described in its pane, and can't be a Student copy (an unredacted
 * Student copy is refused, `isUnredactedStudentCopy`). Today's one-file
 * upload sheet filed them the same way, as it is (`is_redacted: false`).
 *
 * A file is a row here only while it uploads or after it failed; once its
 * draft is saved, the draft's own row takes its place.
 */
export function useOtherFiles({ allowed }: { allowed: boolean }) {
  const requestUpload = useRequestBackworkUploadUrl();
  const confirmUpload = useConfirmBackworkUpload();
  const [rows, setRows] = useState<OtherFile[]>([]);
  // The latest mutations, read when a file goes out.
  const live = useRef({ requestUpload, confirmUpload });
  useLayoutEffect(() => {
    live.current = { requestUpload, confirmUpload };
  });

  const patch = (id: string, change: Partial<OtherFile> | null) =>
    setRows((current) =>
      change === null
        ? current.filter((row) => row.id !== id)
        : current.map((row) => (row.id === id ? { ...row, ...change } : row)),
    );

  const send = async (id: string, file: File) => {
    const inspected = inspectUploadFile(
      "document",
      file,
      MAX_BACKWORK_UPLOAD_BYTES,
    );
    if (!inspected.ok) {
      patch(id, {
        state: "failed",
        reason: W.notPdfRefused(inspected.reason, MAX_BACKWORK_UPLOAD_LABEL),
        retryable: false,
      });
      return;
    }
    patch(id, { state: "uploading", reason: null });
    try {
      const hash = await sha256Hex(new Uint8Array(await file.arrayBuffer()));
      const signed = await live.current.requestUpload.mutateAsync({
        filename: file.name,
        content_type: inspected.contentType,
        size_bytes: file.size,
      });
      const { signedUrl, storagePath } = readSignedUpload(signed);
      await putSignedUpload({
        signedUrl,
        body: file,
        contentType: inspected.contentType,
        upsert: true,
        describeRejection: () => W.couldntUpload,
      });
      await live.current.confirmUpload.mutateAsync({
        storage_path: storagePath,
        file_hash: hash,
        // No copy picked: bulk upload's default, Student copy, is only ever
        // a flattened PDF, and the API refuses one saved as it is.
        ...confirmFields({ ...EMPTY_FIELDS, document_variant: "" }, file.name),
        is_redacted: false,
        draft: true,
      });
      patch(id, null);
    } catch (error) {
      patch(id, {
        state: "failed",
        reason: errorCopy(error, W.couldntUpload),
        retryable: true,
      });
    }
  };

  /** Takes the files that aren't PDFs; answers the rest, for the PDF queue. */
  const split = (collected: CollectedFiles): CollectedFiles => {
    const pdfs = collected.files.filter(isPdfFile);
    const others = collected.files.filter((file) => !isPdfFile(file));
    if (others.length > 0 && allowed) {
      const added = others.map((file): OtherFile => ({
        id: `other-${++nextId}`,
        file,
        state: "uploading",
        reason: null,
        retryable: true,
      }));
      setRows((current) => [...current, ...added]);
      for (const row of added) void send(row.id, row.file);
    }
    return { ...collected, files: pdfs };
  };

  return {
    rows,
    split,
    retry: (row: OtherFile) => {
      if (allowed && row.retryable) void send(row.id, row.file);
    },
    remove: (id: string) => patch(id, null),
  };
}
