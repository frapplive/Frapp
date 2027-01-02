"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  BACKWORK_UPLOAD_WORDS as W,
  EMPTY_BACKWORK_FIELDS,
  confirmBackworkFields,
  putSignedUpload,
  useConfirmBackworkUpload,
  useRequestBackworkUploadUrl,
  type BackworkCourseFields,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  MAX_BACKWORK_UPLOAD_BYTES,
  MAX_BACKWORK_UPLOAD_LABEL,
  inspectUploadFile,
} from "@repo/validation";
import { storeFile } from "@/lib/backwork-bulk/finish";
import { batchGuard, holdOtherFile } from "@/lib/backwork-bulk/session";
import {
  isPdfFile,
  type CollectedFiles,
} from "@/lib/bulk-upload/collect-files";
import { sha256Hex } from "@/lib/bulk-upload/hash";
import { errorToast } from "@repo/ui/web/toast";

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
 * with no details yet but the class Upload was opened from. The draft then joins the list like any other, is
 * described in its pane, and can't be a Student copy (an unredacted
 * Student copy is refused, `isUnredactedStudentCopy`). Today's one-file
 * upload sheet filed them the same way, as it is (`is_redacted: false`).
 *
 * A file is a row here only while it uploads or after it failed; once its
 * draft is saved, the draft's own row takes its place. Such a draft has no
 * copy picked, so it waits for one before Publish takes it
 * (`draftNeedsCopy`).
 *
 * The files go up one at a time, through the PDF queue's own upload step
 * (`storeFile`): its rate-limit waits, and its check before each request that
 * the chapter and account are still the ones the files were dropped under
 * (`batchGuard`). Each is held (`holdOtherFile`) until it is saved or fails,
 * so a chapter switch, sign-out or a closing tab asks first. One that fails
 * after the page closed is said in a toast, as the PDF queue says its own.
 */
export function useOtherFiles({
  allowed,
  userId,
  chapterId,
  course,
}: {
  allowed: boolean;
  userId: string;
  chapterId: string;
  course: BackworkCourseFields | null;
}) {
  const requestUpload = useRequestBackworkUploadUrl();
  const confirmUpload = useConfirmBackworkUpload();
  const [rows, setRows] = useState<OtherFile[]>([]);
  // The latest mutations, read when a file goes out.
  const live = useRef({ requestUpload, confirmUpload });
  useLayoutEffect(() => {
    live.current = { requestUpload, confirmUpload };
  });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // One file at a time: the line's tail.
  const line = useRef<Promise<void>>(Promise.resolve());

  const patch = (id: string, change: Partial<OtherFile> | null) =>
    setRows((current) =>
      change === null
        ? current.filter((row) => row.id !== id)
        : current.map((row) => (row.id === id ? { ...row, ...change } : row)),
    );

  const upload = async (id: string, file: File) => {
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
    const release = holdOtherFile(id);
    const assertChapter = batchGuard(userId, chapterId);
    try {
      await assertChapter();
      const hash = await sha256Hex(new Uint8Array(await file.arrayBuffer()));
      const storagePath = await storeFile(
        file,
        file.name,
        inspected.contentType,
        {
          assertChapter,
          requestUpload: (body) => live.current.requestUpload.mutateAsync(body),
          put: ({ signedUrl, body, signal }) =>
            putSignedUpload({
              signedUrl,
              body,
              signal,
              contentType: inspected.contentType,
              upsert: true,
              describeRejection: () => W.couldntUpload,
            }),
        },
      );
      await assertChapter();
      await live.current.confirmUpload.mutateAsync({
        storage_path: storagePath,
        file_hash: hash,
        // No copy picked: bulk upload's default, Student copy, is only ever
        // a flattened PDF, and the API refuses one saved as it is. The
        // draft waits for its copy before it can be published.
        ...confirmBackworkFields(
          { ...EMPTY_BACKWORK_FIELDS, ...course },
          file.name,
        ),
        is_redacted: false,
        draft: true,
      });
      patch(id, null);
    } catch (error) {
      const reason = errorCopy(error, W.couldntUpload);
      if (!mounted.current) errorToast({ line: W.otherFailedOffPage });
      patch(id, { state: "failed", reason, retryable: true });
    } finally {
      release();
    }
  };

  const send = (id: string, file: File) => {
    patch(id, { state: "uploading", reason: null });
    const next = line.current.then(() => upload(id, file));
    line.current = next.catch(() => undefined);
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
      for (const row of added) send(row.id, row.file);
    }
    return { ...collected, files: pdfs };
  };

  return {
    rows,
    split,
    retry: (row: OtherFile) => {
      if (allowed && row.retryable) send(row.id, row.file);
    },
    remove: (id: string) => patch(id, null),
  };
}
