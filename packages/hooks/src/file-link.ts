import { useCallback } from "react";
import { previewKind } from "./preview-kind";
import { selectDownloadUrl } from "./document-download";
import { useDocument, useDocumentPreview } from "./use-documents";

/**
 * What an open file is drawn from, on web and on the phone: its own link, or
 * for a Word, Excel or PowerPoint file its PDF copy's, which Frapp makes the
 * first time someone opens it (`chapter-docs.md` § Preview).
 *
 * `draws` is false for a file this device won't draw, which asks for nothing.
 */
export function useFileLink(
  doc: (Parameters<typeof previewKind>[0] & { id: string }) | null,
  { draws = true }: { draws?: boolean } = {},
) {
  const kind = doc && draws ? previewKind(doc) : "none";
  const office = kind === "office";
  const id = doc?.id ?? "";
  const own = useDocument(id, { enabled: kind === "pdf" || kind === "image" });
  const copy = useDocumentPreview(id, { enabled: office });
  const read = office ? copy : own;
  const { refetch: readOwn } = own;
  const { refetch: readCopy } = copy;
  const refetch = useCallback(
    () => (office ? readCopy() : readOwn()),
    [office, readCopy, readOwn],
  );
  const freshUrl = useCallback(
    async () =>
      office
        ? ((await readCopy()).data?.url ?? null)
        : (selectDownloadUrl((await readOwn()).data) ?? null),
    [office, readCopy, readOwn],
  );
  const url = office
    ? (copy.data?.url ?? null)
    : (selectDownloadUrl(own.data) ?? null);
  const as = office ? (copy.data?.state === "none" ? "none" : "pdf") : kind;
  // A copy that failed before this opening is no answer to it.
  const failed =
    !url &&
    (read.isError ||
      (office && copy.data?.state === "failed" && copy.isFetchedAfterMount));
  return {
    /** How it is drawn, once that is known: an Office file is a PDF until it turns out to have no copy. */
    as,
    /** It is drawn from a copy Frapp makes, which the first to open it waits for. */
    copied: office,
    url,
    failed,
    /** Where the link stands, for `useLinkRecord`. */
    stands: url
      ? "here"
      : failed && !read.isFetching
        ? "failed"
        : as !== "none"
          ? "coming"
          : office
            ? "no-copy"
            : "here",
    /** Left out where there was no error to say, only a copy that failed. */
    error: read.error ?? undefined,
    isFetching: read.isFetching,
    isPaused: read.isPaused,
    refetch,
    freshUrl,
  } as const;
}
