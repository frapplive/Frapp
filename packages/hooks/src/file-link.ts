import { useCallback } from "react";
import { previewKind, type PreviewKind } from "./preview-kind";
import { selectDownloadUrl } from "./document-download";
import { useBackworkResource } from "./use-backwork";
import { useDocument, useDocumentPreview } from "./use-documents";

/** What a viewer draws an open file from, and how getting it went. */
export type FileLink = {
  /** How it is drawn, once that is known: an Office file is a PDF until it turns out to have no copy. */
  as: PreviewKind;
  /** It is drawn from a copy Frapp makes, which the first to open it waits for. */
  copied: boolean;
  url: string | null;
  failed: boolean;
  /** Where the link stands, for `useLinkRecord`. */
  stands: "coming" | "failed" | "no-copy" | "here";
  /** Left out where there was no error to say, only a copy that failed. */
  error: unknown;
  isFetching: boolean;
  isPaused: boolean;
  refetch: () => Promise<unknown>;
  /** A newly signed link. */
  freshUrl: () => Promise<string | null>;
};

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
): FileLink {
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
    as,
    copied: office,
    url,
    failed,
    stands: url
      ? "here"
      : failed && !read.isFetching
        ? "failed"
        : as !== "none"
          ? "coming"
          : office
            ? "no-copy"
            : "here",
    error: read.error ?? undefined,
    isFetching: read.isFetching,
    isPaused: read.isPaused,
    refetch,
    freshUrl,
  };
}

/**
 * The same for a Backwork file. Frapp makes no copies of these, so a Word,
 * Excel or PowerPoint file has nothing to draw.
 */
export function useBackworkFileLink(file: {
  id: string;
  storage_path: string;
}): FileLink {
  const kind = previewKind(file);
  const as = kind === "office" ? "none" : kind;
  const read = useBackworkResource(file.id, { enabled: as !== "none" });
  const { refetch } = read;
  const url = selectDownloadUrl(read.data);
  const failed = !url && read.isError;
  return {
    as,
    copied: false,
    url,
    failed,
    stands:
      url || as === "none"
        ? "here"
        : failed && !read.isFetching
          ? "failed"
          : "coming",
    error: read.error ?? undefined,
    isFetching: read.isFetching,
    isPaused: read.isPaused,
    refetch,
    freshUrl: useCallback(
      async () => selectDownloadUrl((await refetch()).data),
      [refetch],
    ),
  };
}
