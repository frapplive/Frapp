"use client";

import { useCallback, useEffect, useState } from "react";
import { RESOURCES_WORDS, RESOURCE_MENU_LABELS } from "@repo/hooks";
import type { FileLink } from "@repo/hooks/file-link";
import { useLinkRecord, type FileFrom } from "@repo/hooks/file-opened";
import { previewLabel } from "@repo/hooks/preview-kind";
import { fileExtension } from "@repo/validation";
import { Button, ButtonLink } from "@repo/ui/web/button";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Symbol } from "@repo/ui/web/symbol";
import { loadPdfJs } from "../ui/pdf";
import { FileSkeleton, ImageFile, PdfFile } from "./file-view";

/**
 * An open file, a document's or a Backwork one: drawn, or the notice for a
 * kind the viewer doesn't draw. PDFs and photos are drawn in the browser from
 * their bytes, never loaded as a page (`chapter-docs.md` § Two links).
 */
export function FilePreview({
  file,
  link,
  drive = null,
  from,
  onDownload,
  onOpenInDrive = null,
}: {
  file: { title: string; storage_path?: string | null };
  /**
   * Read again on focus once stale, minting a new one; a photo or a PDF
   * already open keeps what it has, and reads the newer link only if its own
   * failed.
   */
  link: FileLink;
  /** Where its working copy is, for one that lives in Google Drive. */
  drive?: string | null;
  from: FileFrom;
  onDownload: () => void;
  /** In place of `drive`'s own link, while something has to come first. */
  onOpenInDrive?: (() => void) | null;
}) {
  const { as: kind, url, refetch, freshUrl } = link;
  // Bumped once a retry's refetch has landed, so the remounted file reads
  // the fresh link rather than the one that failed.
  const [attempt, setAttempt] = useState(0);
  const restart = useCallback(() => setAttempt((n) => n + 1), []);
  // The reader comes down beside the link and the file, never after them. A
  // failed load is said when the file opens, which asks again.
  useEffect(() => {
    if (kind === "pdf") void loadPdfJs().catch(() => undefined);
  }, [kind]);
  const retry = () => {
    void refetch().then(restart);
  };

  const type =
    kind === "pdf" && !link.copied
      ? "pdf"
      : fileExtension(file.storage_path ?? "");
  const asked = useLinkRecord(link.stands, { from, type });

  const own = (
    <div className="fr:mt-3 fr:flex fr:flex-wrap fr:items-center fr:justify-center fr:gap-2">
      {drive ? (
        <>
          {onOpenInDrive ? (
            <Button
              label={RESOURCE_MENU_LABELS["open-in-drive"]}
              variant="main"
              onClick={onOpenInDrive}
            />
          ) : (
            <ButtonLink
              label={RESOURCE_MENU_LABELS["open-in-drive"]}
              href={drive}
              target="_blank"
              rel="noopener noreferrer"
              variant="main"
            />
          )}
          <Button label={RESOURCE_MENU_LABELS.download} onClick={onDownload} />
        </>
      ) : (
        <Button
          label={RESOURCE_MENU_LABELS.download}
          variant="main"
          onClick={onDownload}
        />
      )}
    </div>
  );
  if (kind === "none") {
    return (
      <div className="fr:flex fr:flex-1 fr:flex-col fr:items-center fr:justify-center fr:gap-1.5 fr:px-pane-pad fr:pb-16 fr:text-center">
        {drive ? (
          <Symbol
            name="drive"
            size="large"
            className="fr:mb-2 fr:text-text-faint"
          />
        ) : null}
        <p className="fr:m-0 fr:text-body fr:font-medium fr:text-text">
          {RESOURCES_WORDS.cantPreview(previewLabel(file))}
        </p>
        {drive ? null : (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {RESOURCES_WORDS.downloadToOpen}
          </p>
        )}
        {own}
      </div>
    );
  }
  if (link.failed) {
    return (
      <div className="fr:px-pane-pad fr:pt-4">
        <ErrorCard
          title={RESOURCES_WORDS.cantShowFile}
          error={link.error}
          retrying={link.isFetching}
          onRetry={retry}
        />
        {/* Only its copy failed: the file itself is still to be had. */}
        {link.copied ? own : null}
      </div>
    );
  }
  if (!url) return <FileSkeleton type={type} />;
  if (kind === "image") {
    // Keyed by attempt, so a Try again (or a newer link after a failure)
    // starts over rather than keeping the last link's failure.
    return (
      <ImageFile
        key={attempt}
        url={url}
        title={file.title}
        onStale={restart}
        onRetry={retry}
        from={from}
        type={type}
      />
    );
  }
  return (
    <PdfFile
      key={attempt}
      url={url}
      title={file.title}
      // A link pinned from an old cache entry can be past its hour; when the
      // load fails and a newer one has arrived since, try that one.
      onStale={restart}
      onRetry={retry}
      freshUrl={freshUrl}
      from={from}
      type={type}
      since={link.copied ? asked : undefined}
    />
  );
}
