"use client";

import { useEffect, useRef, useState } from "react";
import {
  BACKWORK_WORDS,
  useFetchBackworkDownloadUrls,
  zipAllowed,
  type LibraryRow,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  ZipTooLargeError,
  buildBackworkZip,
  saveBlob,
  zipEntryNames,
} from "@/lib/backwork-zip";
import { LinkButton } from "../../ui/section-header";
import { S } from "../../ui/symbol";
import { errorToast, toast } from "../../ui/toast";

/**
 * These files as a zip, at a list's trailing edge (§ Browsing and Search):
 * off past 50 files, saying to narrow further, so the reason is in its words
 * and not only on hover.
 */
export function BackworkZip({
  rows,
  zip: { zipping, make },
}: {
  rows: readonly LibraryRow[];
  zip: BackworkZipping;
}) {
  const count = rows.length;
  if (zipping) {
    return (
      <span
        className="fr:text-label fr:text-text-muted fr:tabular-nums"
        aria-live="polite"
      >
        {BACKWORK_WORDS.zipping(zipping.done, zipping.total)}
      </span>
    );
  }
  if (!zipAllowed(count)) {
    return (
      <span className="fr:text-label fr:text-text-faint">
        {BACKWORK_WORDS.zipNarrow}
      </span>
    );
  }
  return (
    <LinkButton
      track="backwork-view: zip"
      onClick={() => make(rows)}
      className="fr:flex fr:items-center fr:gap-1"
    >
      <S.archive aria-hidden="true" className="fr:size-icon-small" />
      {BACKWORK_WORDS.zip(count)}
    </LinkButton>
  );
}

export type BackworkZipping = ReturnType<typeof useBackworkZip>;

/**
 * The zip itself: signed links for the files (`GET /v1/backwork/download-urls`),
 * fetched and zipped in the browser (`lib/backwork-zip.ts`, which holds the
 * 250 MB cap), then saved. The page holds it, so one under way outlives the
 * search it was asked from; leaving Backwork stops it.
 */
export function useBackworkZip() {
  const fetchUrls = useFetchBackworkDownloadUrls();
  const [zipping, setZipping] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const make = async (rows: readonly LibraryRow[]) => {
    if (abort.current) return;
    const controller = new AbortController();
    abort.current = controller;
    setZipping({ done: 0, total: rows.length });
    try {
      const names = zipEntryNames(
        rows.map((row) => ({
          title: row.title,
          storagePath: row.resource.storage_path,
        })),
      );
      const signed = await fetchUrls(rows.map((row) => row.resource.id));
      const urlById = new Map(
        signed.map((file) => [file.id, file.download_url]),
      );
      const result = await buildBackworkZip(
        rows.map((row, index) => ({
          name: names[index] ?? row.title,
          url: urlById.get(row.resource.id) ?? null,
        })),
        {
          signal: controller.signal,
          onProgress: (done, total) => setZipping({ done, total }),
        },
      );
      saveBlob(
        result.blob,
        `backwork-${new Date().toISOString().slice(0, 10)}.zip`,
      );
      if (result.missed > 0) {
        toast({
          line: BACKWORK_WORDS.zipPartial(result.added, rows.length),
          track: "backwork-view: zip partial",
        });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      errorToast({
        line:
          error instanceof ZipTooLargeError
            ? BACKWORK_WORDS.zipTooLarge
            : failureLine(error, BACKWORK_WORDS.cantZip),
      });
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        setZipping(null);
      }
    }
  };

  return { zipping, make: (rows: readonly LibraryRow[]) => void make(rows) };
}
