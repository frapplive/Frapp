"use client";

import {
  queryOptions,
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { RETRIES_RATE_LIMIT_META } from "@repo/observability";
import { readDocumentChannelReach } from "@repo/chat-core/dispatch";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { heldRow } from "./held-row";
import {
  selectChannelAccessOptions,
  type ChannelAccessOption,
} from "./channel-access";
import { KEPT_WHILE_OPEN } from "./warm-reads";

type DocumentRowDto = components["schemas"]["ChapterDocumentDto"];

/** What every read of a list of documents is kept under. */
export function documentListsKey(chapterId: string | null) {
  return ["documents", chapterId, "list"] as const;
}

/** What Resources' summary is kept under. */
export function documentsSummaryKey(chapterId: string | null) {
  return ["documents", chapterId, "summary"] as const;
}

/** The read useDocumentsSummary makes, for a screen that loads it ahead. */
export function documentsSummaryQuery(
  client: FrappClient,
  chapterId: string | null,
) {
  return queryOptions({
    queryKey: documentsSummaryKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/documents/summary", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
    gcTime: KEPT_WHILE_OPEN,
  });
}

/**
 * What Resources opens with (#7680): every folder with how many files it
 * holds, and only the files the first page names. A folder's own files are
 * `useDocuments({ folder })`.
 */
export function useDocumentsSummary(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...documentsSummaryQuery(client, chapterId),
    enabled: options?.enabled ?? true,
  });
}

/** Finds a file in the lists this app already read, a folder's or a search's. */
function useReadHeldDocument() {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return (id: string) =>
    queryClient
      .getQueriesData({ queryKey: documentListsKey(chapterId) })
      .map(([key]) => heldRow<DocumentRowDto>(queryClient, key, id))
      .find(Boolean);
}

/** A file as some list this app already read has it. */
export function useHeldDocument(id: string) {
  const held = useReadHeldDocument();
  return id ? held(id) : undefined;
}

/** Reads the folders again, for a form that checks its own hasn't moved. */
export function useRereadFolders() {
  const { refetch } = useDocumentsSummary({ enabled: false });
  return async () => ({ data: (await refetch()).data?.folders });
}

/**
 * What a folder is called as this is asked, by its id: `null` for the top,
 * `undefined` for one that has gone. A file is filed by its folder's name,
 * and a folder can be renamed between its being picked and the file going up.
 */
export function useFolderNameNow() {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return async (id: string | null): Promise<string | null | undefined> => {
    if (id === null) return null;
    const read = documentsSummaryQuery(client, chapterId);
    const summary = await queryClient.fetchQuery(read).catch((error) => {
      const kept = queryClient.getQueryData(read.queryKey);
      if (!kept) throw error;
      return kept;
    });
    return summary.folders.find((folder) => folder.id === id)?.name;
  };
}

/** The read useDocuments makes, for a screen that loads it ahead (#7607). */
export function documentsQuery(
  client: FrappClient,
  chapterId: string | null,
  options?: { folder?: string; search?: string; minutes?: boolean },
) {
  const folder = options?.folder;
  const search = options?.search;
  const minutes = options?.minutes ? "true" : undefined;
  return queryOptions({
    queryKey: [...documentListsKey(chapterId), folder, search, minutes],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/documents", {
        signal,
        // The API leaves minutes rows out unless asked, for builds from
        // before them as much as for the readers above.
        params: { query: { folder, search, minutes } },
      });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
  });
}

/**
 * List documents, optionally narrowed to a folder or a title search.
 *
 * `minutes` adds the rows that file meetings' posted minutes (#5949). Only the
 * Documents screens ask: those rows have no file, so a reader that offers its
 * rows as links (the Frapp link picker, which offers minutes as minutes)
 * keeps the files-only list it had, and the read that leaves them out stays
 * batchable on the first screen (`first-screen-batch.ts` skips a read with a
 * query).
 *
 * The chapter id is in the key but **not** in an `enabled` gate: the endpoint
 * resolves the chapter from the request header server-side, so the request is
 * well-formed either way — but two chapters' libraries must not share a cache
 * entry, which is what `["documents", folder]` alone did.
 */
export function useDocuments(options?: {
  folder?: string;
  search?: string;
  minutes?: boolean;
  enabled?: boolean;
}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...documentsQuery(client, chapterId, options),
    enabled: options?.enabled ?? true,
  });
}

/**
 * How many members of a channel can't open a document (#8187,
 * `GET /v1/documents/{id}/channel-reach`): what the composer says before a
 * document is sent there, since sending it never changes who can open it.
 * Off until both ids are set. Under `["documents", chapterId]`, so a document
 * write's invalidation (an access change above all) re-reads it.
 */
export function useDocumentChannelReach(
  documentId: string | null | undefined,
  channelId: string | null | undefined,
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: ["documents", chapterId, "channel-reach", documentId, channelId],
    queryFn: ({ signal }) =>
      readDocumentChannelReach(client, documentId!, channelId!, signal),
    staleTime: 30_000,
    enabled: Boolean(documentId && channelId),
  });
}

/** The read useDocumentFolders makes, for a screen that loads it ahead (#7607). */
export function documentFoldersQuery(
  client: FrappClient,
  chapterId: string | null,
) {
  return queryOptions({
    queryKey: ["documents", chapterId, "folders"],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/documents/folders", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 300_000,
  });
}

/**
 * The chapter's document folders, in display order.
 *
 * `GET /v1/documents/folders` has existed since the documents module landed and
 * had no caller until the mobile library (C4 of #937) needed folder chips —
 * deriving the list from the documents themselves would silently omit every
 * empty folder.
 */
export function useDocumentFolders(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...documentFoldersQuery(client, chapterId),
    enabled: options?.enabled ?? true,
  });
}

/**
 * Invalidate everything a folder or type write can have changed.
 *
 * Scoped to `["documents", chapterId]`, not the bare `["documents"]` the
 * document mutations below still use: folder writes are chapter-scoped and
 * blowing away every chapter's cache on a rename is the leak #784 is about.
 *
 * It has to cover the *document* lists too, not just the folder list. A rename
 * re-files documents server-side (`chapter-document.service.ts` renames the
 * documents before the folder row) and a delete moves them to root, so the
 * rows carry a `folder` value that is stale the moment either settles. Both
 * live under this prefix, so one call is enough.
 */
function useInvalidateDocumentFolders() {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return () => {
    void queryClient.invalidateQueries({
      queryKey: ["documents", chapterId],
    });
    // An open file's own read (`useDocument`), which names it on its page.
    void queryClient.invalidateQueries({
      predicate: ({ queryKey }) =>
        queryKey[0] === "documents" && queryKey.length === 2,
    });
  };
}

/**
 * Puts what a write answered on the file's own read (`useDocument`), which its
 * page draws from where the lists don't carry the file: marked stale alone, it
 * would go on saying what it said before until something read it again.
 */
function useKeepWrittenDocument() {
  const queryClient = useQueryClient();
  return (row: Partial<DocumentRowDto> & { id: string }) =>
    queryClient.setQueryData<DocumentRowDto>(
      ["documents", row.id],
      (current) => (current ? { ...current, ...row } : current),
    );
}

/**
 * Makes a folder: at the top level (`chapter_docs:manage`), or, with
 * `inside_folder_id`, inside a folder the member may add a file to (#6605,
 * `chapter-docs.md` § Folder levels). One made inside another is named
 * under it ("Rush / Flyers" from "Flyers") and starts with its lists, so
 * `who_can_see` isn't sent with it.
 */
export function useCreateDocumentFolder() {
  const client = useFrappClient();
  const invalidate = useInvalidateDocumentFolders();
  return useMutation({
    mutationKey: ["documents", "create-document-folder"],
    mutationFn: async (
      body: components["schemas"]["CreateDocumentFolderDto"],
    ) => {
      const { data, error } = await client.POST("/v1/documents/folders", {
        body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: invalidate,
  });
}

/**
 * Sets who can see, edit and manage a folder (#6605, § Folder levels; board
 * R4Access): the three lists together, for someone who can manage it.
 * `who_can_see: null` is "Everyone else: Can view". With
 * `include_folders_inside`, the folders inside that held the same lists
 * take the new ones, and the answer counts those and the ones that kept
 * their own, so a screen can say "Covers the 6 folders inside".
 *
 * A 409 means the lists changed since they were read: nothing was saved,
 * and the folders are re-read either way.
 */
export function useSetFolderLevels() {
  const client = useFrappClient();
  const invalidate = useInvalidateDocumentFolders();
  return useMutation({
    mutationKey: ["documents", "set-folder-levels"],
    mutationFn: async ({
      id,
      ...body
    }: {
      id: string;
    } & components["schemas"]["SetDocumentFolderAccessDto"]) => {
      const { data, error } = await client.PUT(
        "/v1/documents/folders/{id}/access",
        { params: { path: { id } }, body },
      );
      if (error) throw error;
      return data;
    },
    onSettled: invalidate,
  });
}

/**
 * Rename, reorder and who can see are one route: `PATCH` takes any of
 * `name`, `sort_order` and `who_can_see` (`null` opens it to everyone).
 */
export function useUpdateDocumentFolder() {
  const client = useFrappClient();
  const invalidate = useInvalidateDocumentFolders();
  return useMutation({
    mutationKey: ["documents", "update-document-folder"],
    mutationFn: async ({
      id,
      ...body
    }: {
      id: string;
      name?: string;
      sort_order?: number;
      who_can_see?: string[] | null;
    }) => {
      const { data, error } = await client.PATCH("/v1/documents/folders/{id}", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: invalidate,
  });
}

/**
 * What a who-can-see list may hold (the chapter's tiers, roles and groups,
 * as a channel's list offers them), and the tiers any list the caller sets
 * always keeps: their own and every tier above it (#3642 piece 1).
 */
export function useDocumentAccessOptions(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: ["documents", chapterId, "access-options"],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/documents/access-options", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 300_000,
    enabled: options?.enabled ?? true,
  });
}

/**
 * What a document "Who can see" field offers (#3642 piece 1,
 * `chapter-docs.md` § Who can see), read off `useDocumentAccessOptions` and
 * shared by web's dialogs and the phone's upload sheet: the chapter's tiers,
 * roles and groups, as a channel's list offers them, and the tiers every
 * list the caller writes keeps (their own and those above). `canLimit` is
 * false while those load, when they fail, and for a caller outside every
 * tier, who may not set a list (but may lift one: the API takes `null`).
 */
export function documentAccessChoices(query: {
  data?: { options?: unknown; always?: string[] | null } | undefined;
  isSuccess: boolean;
  isError: boolean;
}) {
  const options: ChannelAccessOption[] = selectChannelAccessOptions(
    query.data?.options,
  );
  const locked = query.data?.always ?? null;
  // Decided by the data held, not the last fetch: a background refetch that
  // fails leaves good options cached, and the field stays as it was.
  const loaded = query.data !== undefined;
  return {
    options,
    optionsState: loaded
      ? ("ready" as const)
      : query.isError
        ? ("error" as const)
        : ("loading" as const),
    locked: locked ?? [],
    canLimit: loaded && locked !== null,
  };
}

/**
 * Sets who can see one file: `null` follows its folder, a list narrows it.
 * Its uploader or a member with Manage documents may (#3642 piece 1).
 */
export function useSetDocumentAccess() {
  const client = useFrappClient();
  const invalidate = useInvalidateDocumentFolders();
  const keep = useKeepWrittenDocument();
  return useMutation({
    mutationKey: ["documents", "set-document-access"],
    mutationFn: async ({
      id,
      who_can_see,
    }: {
      id: string;
      who_can_see: string[] | null;
    }) => {
      const { data, error } = await client.PUT("/v1/documents/{id}/access", {
        params: { path: { id } },
        body: { who_can_see },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (row) => {
      keep(row);
      invalidate();
    },
  });
}

/**
 * Rename a file, move it to another folder, or both (#5563): `PATCH
 * /v1/documents/{id}` with a new `title`, a `folder` (`null` for no folder),
 * or both. Who may is `mayDoToDocument`
 * (`document-actions.ts` in `@repo/validation`); the server answers a refusal in a member's words.
 */
export function useUpdateDocument() {
  const client = useFrappClient();
  const invalidate = useInvalidateDocumentFolders();
  const keep = useKeepWrittenDocument();
  return useMutation({
    mutationKey: ["documents", "update-document"],
    mutationFn: async ({
      id,
      ...body
    }: {
      id: string;
    } & components["schemas"]["UpdateDocumentDto"]) => {
      const { data, error } = await client.PATCH("/v1/documents/{id}", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      return data;
    },
    // Folders too: a move into a new name makes that folder.
    onSuccess: (row) => {
      keep(row);
      invalidate();
    },
  });
}

/**
 * Moves up to 200 files into one folder, or to the top level with
 * `folder: null` (`POST /v1/documents/move`, `chapter-docs.md` § Rename and
 * move). All or none: one file the member may not move, or a copy from the
 * connected Drive folder, refuses the whole move in a member's words. It
 * answers the files as moved; one deleted meanwhile is left out.
 */
export function useMoveDocuments() {
  const client = useFrappClient();
  const invalidate = useInvalidateDocumentFolders();
  const keep = useKeepWrittenDocument();
  return useMutation({
    mutationKey: ["documents", "move-documents"],
    mutationFn: async (body: components["schemas"]["MoveDocumentsDto"]) => {
      const { data, error } = await client.POST("/v1/documents/move", {
        body,
      });
      if (error) throw error;
      return data;
    },
    // Folders too: a move into a new name makes that folder.
    onSuccess: (moved) => {
      moved.forEach(keep);
      invalidate();
    },
  });
}

export function useDeleteDocumentFolder() {
  const client = useFrappClient();
  const invalidate = useInvalidateDocumentFolders();
  return useMutation({
    mutationKey: ["documents", "delete-document-folder"],
    mutationFn: async (id: string) => {
      const { data, error } = await client.DELETE(
        "/v1/documents/folders/{id}",
        { params: { path: { id } } },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: invalidate,
  });
}

/**
 * The chapter's document types, in display order (#3642). The upload form
 * offers them as its type choices, and an officer edits them from there.
 */
export function useDocumentTypes(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: ["documents", chapterId, "types"],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/documents/types", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 300_000,
    enabled: options?.enabled ?? true,
  });
}

export type DocumentTypeRow = components["schemas"]["DocumentTypeDto"];

/*
  A type write invalidates the whole chapter's documents prefix, as a folder
  write does: a rename renames the type on its documents and a delete clears
  it, so the document lists are stale too.
*/

export function useCreateDocumentType() {
  const client = useFrappClient();
  const invalidate = useInvalidateDocumentFolders();
  return useMutation({
    mutationKey: ["documents", "create-document-type"],
    mutationFn: async (body: { name: string; sort_order?: number }) => {
      const { data, error } = await client.POST("/v1/documents/types", {
        body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: invalidate,
  });
}

/** Rename and reorder are one route, as for folders. */
export function useUpdateDocumentType() {
  const client = useFrappClient();
  const invalidate = useInvalidateDocumentFolders();
  return useMutation({
    mutationKey: ["documents", "update-document-type"],
    mutationFn: async ({
      id,
      ...body
    }: {
      id: string;
      name?: string;
      sort_order?: number;
    }) => {
      const { data, error } = await client.PATCH("/v1/documents/types/{id}", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteDocumentType() {
  const client = useFrappClient();
  const invalidate = useInvalidateDocumentFolders();
  return useMutation({
    mutationKey: ["documents", "delete-document-type"],
    mutationFn: async (id: string) => {
      const { data, error } = await client.DELETE("/v1/documents/types/{id}", {
        params: { path: { id } },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: invalidate,
  });
}

export function useDocument(id: string, options?: { enabled?: boolean }) {
  const client = useFrappClient();
  return useQuery({
    queryKey: ["documents", id],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/documents/{id}", {
        signal,
        params: { path: { id } },
      });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
    enabled: !!id && (options?.enabled ?? true),
  });
}

type PreviewCopy = components["schemas"]["DocumentPreviewDto"];

/** How soon to ask again after a file that is still being converted. */
const CONVERTING_POLL_MS = 1_000;

/**
 * The PDF copy a Word, Excel or PowerPoint file is shown as. The first to open
 * one waits while it is made, so this asks until there is an answer.
 */
export const previewCopyOptions = (
  queryKey: readonly unknown[],
  queryFn: (context: { signal: AbortSignal }) => Promise<PreviewCopy>,
) =>
  queryOptions({
    queryKey,
    queryFn,
    // Only a copy is worth keeping: a file that failed is asked for afresh.
    staleTime: (query) => (query.state.data?.state === "ready" ? 60_000 : 0),
    // An ask that failed is the member's to try again, not this one's.
    refetchInterval: ({ state }) =>
      state.data?.state === "converting" && state.status !== "error"
        ? CONVERTING_POLL_MS
        : false,
  });

export function useDocumentPreview(id: string, options: { enabled: boolean }) {
  const client = useFrappClient();
  return useQuery({
    ...previewCopyOptions(["documents", id, "preview"], async ({ signal }) => {
      const { data, error } = await client.GET("/v1/documents/{id}/preview", {
        signal,
        params: { path: { id } },
      });
      if (error) throw error;
      return data;
    }),
    enabled: !!id && options.enabled,
  });
}

/**
 * Fetch a document's freshly signed `downloadUrl` on demand.
 *
 * A mutation rather than a query even though it is a `GET`, matching
 * `useGetServiceProofUrl`. Opening a document is an action taken once, not
 * state a screen observes, and expressing it as a query means the *cached*
 * result answers the next attempt: a tap that failed on a dropped connection
 * would keep failing instantly from the cached error for the rest of the
 * `gcTime` window, never reaching the network again. It also keeps the signed
 * URL — which expires — out of the cache.
 */
export function useDocumentDownloadUrl() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["documents", "document-download-url"],
    mutationFn: async (id: string) => {
      const { data, error } = await client.GET("/v1/documents/{id}", {
        params: { path: { id } },
      });
      if (error) throw error;
      return data;
    },
  });
}

export function useRequestDocumentUploadUrl() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["documents", "request-document-upload-url"],
    // The generated body, so `size_bytes` reaches the API's own size check
    // from the phone (#3399); web's call site still omits it (#1515).
    mutationFn: async (
      body: components["schemas"]["RequestDocumentUploadUrlDto"],
    ) => {
      const { data, error } = await client.POST("/v1/documents/upload-url", {
        body,
      });
      if (error) throw error;
      return data;
    },
  });
}

/** Signed upload links for up to 25 files in one call (folder import, #2242). */
export function useRequestDocumentUploadUrls() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["documents", "request-document-upload-urls"],
    // Its one caller, the folder import, waits out a 429 and sends again, so
    // the reporter leaves its 429s out of Sentry; the import reports the one
    // it gives up on (#5939).
    meta: { [RETRIES_RATE_LIMIT_META]: true },
    mutationFn: async (
      body: components["schemas"]["RequestDocumentUploadUrlsDto"],
    ) => {
      const { data, error } = await client.POST("/v1/documents/upload-urls", {
        body,
      });
      if (error) throw error;
      return data;
    },
  });
}

/**
 * Files up to 25 uploads in one call (folder import, #2242); each result says
 * whether its document was filed. It doesn't invalidate the library: an
 * import calls this every few seconds, so it refreshes the list once, when it
 * ends ({@link useInvalidateDocuments}).
 */
export function useConfirmDocumentUploads() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["documents", "confirm-document-uploads"],
    // Its one caller, the folder import, waits out a 429 and sends again, so
    // the reporter leaves its 429s out of Sentry; the import reports the one
    // it gives up on (#5939).
    meta: { [RETRIES_RATE_LIMIT_META]: true },
    mutationFn: async (
      body: components["schemas"]["ConfirmDocumentUploadsDto"],
    ) => {
      const { data, error } = await client.POST("/v1/documents/batch", {
        body,
      });
      if (error) throw error;
      return data;
    },
  });
}

/** Refreshes every chapter's document lists, as a single upload does. */
export function useInvalidateDocuments() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ["documents"] });
  };
}

export function useConfirmDocumentUpload() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["documents", "confirm-document-upload"],
    mutationFn: async (
      body: components["schemas"]["ConfirmDocumentUploadDto"],
    ) => {
      const { data, error } = await client.POST("/v1/documents", { body });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
  });
}

/**
 * A signed upload link for a new version of one uploaded file (#6055): the
 * same check as an upload's, for the file's uploader or whoever manages
 * documents, never a Drive file or minutes. Nothing changes until
 * {@link useReplaceDocumentFile} confirms it.
 */
export function useRequestDocumentVersionUploadUrl() {
  const client = useFrappClient();
  return useMutation({
    mutationKey: ["documents", "request-document-version-upload-url"],
    mutationFn: async ({
      id,
      ...body
    }: {
      id: string;
    } & components["schemas"]["RequestDocumentUploadUrlDto"]) => {
      const { data, error } = await client.POST(
        "/v1/documents/{id}/version-upload-url",
        { params: { path: { id } }, body },
      );
      if (error) throw error;
      return data;
    },
  });
}

/**
 * Puts a new version's uploaded file in place of a document's (#6055): the
 * same document, id, folder, list, pin and stars, with the new file. The
 * library and the open viewer refetch, so both show it. The document's own
 * read (`useDocument`) is reset, not only invalidated: its signed links name
 * the deleted file, and the viewer's Download reuses links in hand while
 * they are fresh, so none may outlive the version.
 */
export function useReplaceDocumentFile() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["documents", "replace-document-file"],
    mutationFn: async ({
      id,
      ...body
    }: { id: string } & components["schemas"]["ReplaceDocumentFileDto"]) => {
      const { data, error } = await client.PUT("/v1/documents/{id}/file", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (_data, { id }) => {
      // Its PDF copy's link too, which is under the same key.
      void queryClient.resetQueries({ queryKey: ["documents", id] });
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
  });
}

export function useDeleteDocument() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ["documents", "delete-document"],
    mutationFn: async (id: string) => {
      const { data, error } = await client.DELETE("/v1/documents/{id}", {
        params: { path: { id } },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
  });
}

// ---------------------------------------------------------------------------
// Pins (chapter-wide) and stars (each member's own), #3934.
// `spec/behavior/chapter-docs.md` § Pinned and starred.
// ---------------------------------------------------------------------------

/** What a pin or a star points at. */
export type DocumentMarkTarget =
  { kind: "folder"; id: string } | { kind: "document"; id: string };

/** The caller's own starred folder and document ids. */
export interface DocumentStarIds {
  folder_ids: string[];
  document_ids: string[];
}

const NO_STARS: DocumentStarIds = { folder_ids: [], document_ids: [] };

export function documentStarsKey(chapterId: string | null | undefined) {
  return ["documents", chapterId, "stars"] as const;
}

/** The read useDocumentStars makes, for a screen that loads it ahead. */
export function documentStarsQuery(
  client: FrappClient,
  chapterId: string | null,
) {
  return queryOptions({
    queryKey: documentStarsKey(chapterId),
    queryFn: async ({ signal }): Promise<DocumentStarIds> => {
      const { data, error } = await client.GET("/v1/documents/stars", {
        signal,
      });
      if (error) throw error;
      return data ?? NO_STARS;
    },
    staleTime: 300_000,
    gcTime: KEPT_WHILE_OPEN,
  });
}

/**
 * The caller's starred folders and documents in the active chapter. Private to
 * the caller: the server answers with their stars alone.
 */
export function useDocumentStars(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...documentStarsQuery(client, chapterId),
    // The route is behind the documents module: a caller that reads no
    // library (Backwork alone, a council) asks for none (#7900).
    enabled: options?.enabled ?? true,
  });
}

/** `stars` with `target` starred or not, leaving the input unchanged. */
export function withStar(
  stars: DocumentStarIds,
  target: DocumentMarkTarget,
  starred: boolean,
): DocumentStarIds {
  const field = target.kind === "folder" ? "folder_ids" : "document_ids";
  const rest = stars[field].filter((id) => id !== target.id);
  return { ...stars, [field]: starred ? [...rest, target.id] : rest };
}

/**
 * Stars or unstars a folder or a document for the caller.
 *
 * Optimistic, because a star is the caller's own: the mark moves on the tap.
 * Two rules from `useSidebarWrite` (`use-chat-sidebar.ts`), which met the
 * same hazards first:
 *
 * - The chapter is captured when the write starts. TanStack pushes each
 *   render's options onto a write still in flight, so a key read at settle
 *   time would file a write sent in one chapter under the next.
 * - Every write ends by re-reading the server, and a failure re-reads rather
 *   than restoring a snapshot: a snapshot taken before a second tap would
 *   undo that tap's star along with the failed one.
 */
export function useSetDocumentStar() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const held = useReadHeldDocument();
  return useMutation({
    mutationKey: ["documents", "set-document-star"],
    mutationFn: async ({
      target,
      starred,
    }: {
      target: DocumentMarkTarget;
      starred: boolean;
    }) => {
      const params = { params: { path: { id: target.id } } };
      const { error } =
        target.kind === "folder"
          ? starred
            ? await client.PUT("/v1/documents/folders/{id}/star", params)
            : await client.DELETE("/v1/documents/folders/{id}/star", params)
          : starred
            ? await client.PUT("/v1/documents/{id}/star", params)
            : await client.DELETE("/v1/documents/{id}/star", params);
      if (error) throw error;
    },
    onMutate: async ({ target, starred }) => {
      const key = documentStarsKey(chapterId);
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<DocumentStarIds>(key, (current) =>
        withStar(current ?? NO_STARS, target, starred),
      );
      // Starred draws its files from the summary, so one starred inside a
      // folder joins it now, not once the summary has read again.
      const row =
        starred && target.kind === "document" ? held(target.id) : undefined;
      if (row) {
        const summary = documentsSummaryQuery(client, chapterId).queryKey;
        await queryClient.cancelQueries({ queryKey: summary });
        queryClient.setQueryData(summary, (current) =>
          !current || current.documents.some(({ id }) => id === row.id)
            ? current
            : { ...current, documents: [...current.documents, row] },
        );
      }
      return { key };
    },
    onSettled: (_data, _error, { target }, context) => {
      if (!context) return;
      void queryClient.invalidateQueries({ queryKey: context.key });
      // Which carries the starred files, wherever they are filed.
      if (target.kind === "document") {
        void queryClient.invalidateQueries({
          queryKey: ["documents", context.key[1], "summary"],
        });
      }
    },
  });
}

/**
 * Pins or unpins a folder or a document for the whole chapter. Needs
 * `chapter_docs:manage`. Not optimistic: a pin changes what everyone sees,
 * so the mark moves when the server has it. Re-reads the folder and document
 * lists, which carry `pinned_at`, before it settles.
 */
export function useSetDocumentPin() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const keep = useKeepWrittenDocument();
  return useMutation({
    mutationKey: ["documents", "set-document-pin"],
    mutationFn: async ({
      target,
      pinned,
    }: {
      target: DocumentMarkTarget;
      pinned: boolean;
    }) => {
      const params = { params: { path: { id: target.id } } };
      const { data, error } =
        target.kind === "folder"
          ? pinned
            ? await client.PUT("/v1/documents/folders/{id}/pin", params)
            : await client.DELETE("/v1/documents/folders/{id}/pin", params)
          : pinned
            ? await client.PUT("/v1/documents/{id}/pin", params)
            : await client.DELETE("/v1/documents/{id}/pin", params);
      if (error) throw error;
      return data;
    },
    // Returned, so the pin stays pending until the lists carry the new
    // `pinned_at`: a folder move worked out from the old one would save an
    // arrangement the pin contradicts.
    onSuccess: (row, { target }) => {
      if (target.kind === "document") {
        keep({ id: target.id, pinned_at: row?.pinned_at ?? null });
      }
      return queryClient.invalidateQueries({
        queryKey: ["documents", chapterId],
      });
    },
  });
}
