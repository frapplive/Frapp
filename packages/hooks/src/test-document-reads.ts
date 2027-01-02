import type { DocumentRow } from "./resources-fixtures";
import type { ResourcesData } from "./resources-view";

/** How a read of files stands: read when left out. */
type FileReads = "waiting" | "failed";

/**
 * The reads behind an open folder, a file and a search for a spec's
 * `vi.mock("@repo/hooks/use-documents")`, at their own path so the shared
 * hooks read these: `source.data` is the page's (`resourcesDataFixture`), and
 * `source.files` every file where the page holds only some of them. In a
 * file of its own, importing types alone: the mock can't wait on a module
 * that reads the one it stands in for.
 */
export function documentReadMocks(source: {
  data: unknown;
  files?: readonly DocumentRow[];
  fileReads?: FileReads;
  rereadFiles?: () => void;
  /** What an Office file's PDF copy is read as: none when left out. */
  preview?: { state: string; url: string | null };
  rereadPreview?: () => void;
  /** The member's own stars. */
  stars?: unknown;
}) {
  const every = () =>
    source.files ??
    (source.data as ResourcesData | null)?.index?.documents ??
    [];
  const read = <T>(enabled: boolean, answer: () => T) => {
    const has = enabled && !source.fileReads;
    const failed = enabled && source.fileReads === "failed";
    return {
      data: has ? answer() : undefined,
      isError: failed,
      error: failed ? { statusCode: 503, message: "down" } : null,
      isLoading: enabled && source.fileReads === "waiting",
      isFetching: enabled && source.fileReads === "waiting",
      refetch: async () => source.rereadFiles?.(),
    };
  };
  return {
    useDocumentStars: () => ({
      data: source.stars,
      isError: false,
      error: null,
    }),
    useDocuments: (options?: { folder?: string; enabled?: boolean }) =>
      read(options?.enabled !== false, () =>
        options?.folder === undefined
          ? every()
          : every().filter((doc) => doc.folder === options.folder),
      ),
    useDocument: (id: string, options?: { enabled?: boolean }) =>
      read(!!id && options?.enabled !== false, () =>
        every().find((doc) => doc.id === id),
      ),
    useDocumentPreview: (_id: string, options: { enabled: boolean }) => ({
      data: options.enabled
        ? (source.preview ?? { state: "none", url: null })
        : undefined,
      isError: false,
      error: null,
      isFetching: false,
      isFetchedAfterMount: true,
      isPaused: false,
      refetch: async () => {
        source.rereadPreview?.();
        return { data: source.preview };
      },
    }),
    useHeldDocument: () => undefined,
    useRereadFolders: () => async () => ({ data: undefined }),
    useFolderNameNow: () => async (id: string | null) =>
      id === null
        ? null
        : (source.data as ResourcesData).folderRows?.find(
            (folder) => folder.id === id,
          )?.name,
  };
}
