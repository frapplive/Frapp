import { renderHook, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import {
  useConfirmDocumentUpload,
  useCreateDocumentFolder,
  useMoveDocuments,
  useSetFolderLevels,
  useDeleteDocumentFolder,
  useRequestDocumentUploadUrl,
  useRequestDocumentVersionUploadUrl,
  useReplaceDocumentFile,
  useDocuments,
  useFolderNameNow,
  useHeldDocument,
  useRereadFolders,
  useDocumentChannelReach,
  useUpdateDocument,
  useUpdateDocumentFolder,
  useDocumentStars,
  useSetDocumentPin,
  useSetDocumentStar,
  withStar,
  documentAccessChoices,
} from "./use-documents";
import { documentRow, folderRow } from "./resources-fixtures";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const createWrapper = (queryClient: QueryClient, mockClient: unknown) =>
  createHookWrapper({ queryClient, client: mockClient });

describe("useDocuments", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  it("passes folder in query params when provided", async () => {
    const mockGet = vi.fn().mockResolvedValue({
      data: [{ id: "doc-1" }],
      error: null,
    });
    const mockClient = { GET: mockGet };

    const { result } = renderHook(() => useDocuments({ folder: "finance" }), {
      wrapper: createWrapper(queryClient, mockClient),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(mockGet).toHaveBeenCalledWith("/v1/documents", {
      signal: expect.any(AbortSignal),
      params: {
        query: { folder: "finance", search: undefined, minutes: undefined },
      },
    });
  });

  it("passes search in query params when provided", async () => {
    const mockGet = vi.fn().mockResolvedValue({
      data: [{ id: "doc-1" }],
      error: null,
    });
    const mockClient = { GET: mockGet };

    const { result } = renderHook(() => useDocuments({ search: "bylaws" }), {
      wrapper: createWrapper(queryClient, mockClient),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(mockGet).toHaveBeenCalledWith("/v1/documents", {
      signal: expect.any(AbortSignal),
      params: {
        query: { folder: undefined, search: "bylaws", minutes: undefined },
      },
    });
  });

  it("passes undefined folder in query params when omitted", async () => {
    const mockGet = vi.fn().mockResolvedValue({
      data: [{ id: "doc-1" }],
      error: null,
    });
    const mockClient = { GET: mockGet };

    const { result } = renderHook(() => useDocuments(), {
      wrapper: createWrapper(queryClient, mockClient),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(mockGet).toHaveBeenCalledWith("/v1/documents", {
      signal: expect.any(AbortSignal),
      params: {
        query: { folder: undefined, search: undefined, minutes: undefined },
      },
    });
  });

  it("asks for minutes rows only when the caller does (#5949)", async () => {
    const mockGet = vi.fn().mockResolvedValue({
      data: [{ id: "doc-1" }],
      error: null,
    });
    const mockClient = { GET: mockGet };

    const { result } = renderHook(() => useDocuments({ minutes: true }), {
      wrapper: createWrapper(queryClient, mockClient),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(mockGet).toHaveBeenCalledWith("/v1/documents", {
      signal: expect.any(AbortSignal),
      params: {
        query: { folder: undefined, search: undefined, minutes: "true" },
      },
    });
  });
});

describe("useConfirmDocumentUpload", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  it("should successfully confirm a document upload and invalidate queries", async () => {
    const mockPost = vi.fn().mockResolvedValue({
      data: { id: "doc-123", title: "Test Doc" },
      error: null,
    });

    const mockClient = {
      POST: mockPost,
    };

    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useConfirmDocumentUpload(), {
      wrapper: createWrapper(queryClient, mockClient),
    });

    const mockPayload = {
      storage_path: "test/path",
      title: "Test Title",
      description: "Test description",
      folder: "test-folder",
    };

    result.current.mutate(mockPayload);

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(mockPost).toHaveBeenCalledWith("/v1/documents", {
      body: mockPayload,
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["documents"] });
  });

  it("should throw an error if the request fails", async () => {
    const mockError = new Error("Upload confirmation failed");

    const mockPost = vi.fn().mockResolvedValue({
      data: null,
      error: mockError,
    });

    const mockClient = {
      POST: mockPost,
    };

    const { result } = renderHook(() => useConfirmDocumentUpload(), {
      wrapper: createWrapper(queryClient, mockClient),
    });

    const mockPayload = {
      storage_path: "error/path",
      title: "Error Title",
    };

    result.current.mutate(mockPayload);

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.error).toEqual(mockError);
  });
});

describe("useRequestDocumentUploadUrl", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  it("should request an upload URL with the exact POST payload", async () => {
    const uploadHandshake = {
      upload_url: "https://storage.example.com/upload",
      storage_path: "documents/chapter-1/file.pdf",
    };
    const mockPost = vi.fn().mockResolvedValue({
      data: uploadHandshake,
      error: null,
    });
    const mockClient = { POST: mockPost };
    const requestBody = {
      filename: "file.pdf",
      content_type: "application/pdf",
    };

    const { result } = renderHook(() => useRequestDocumentUploadUrl(), {
      wrapper: createWrapper(queryClient, mockClient),
    });

    result.current.mutate(requestBody);

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    expect(mockPost).toHaveBeenCalledWith("/v1/documents/upload-url", {
      body: requestBody,
    });
    expect(result.current.data).toEqual(uploadHandshake);
  });

  it("should surface API errors from upload URL requests", async () => {
    const mockError = new Error("Failed to request upload URL");
    const mockPost = vi.fn().mockResolvedValue({
      data: null,
      error: mockError,
    });
    const mockClient = { POST: mockPost };

    const { result } = renderHook(() => useRequestDocumentUploadUrl(), {
      wrapper: createWrapper(queryClient, mockClient),
    });

    result.current.mutate({
      filename: "file.pdf",
      content_type: "application/pdf",
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(result.current.error).toEqual(mockError);
  });
});

// #6055: a new version is minted on the document's own route and confirmed
// with PUT /v1/documents/{id}/file.
describe("new version mutations", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  it("asks for the version link on the document's route, with the rest as the body", async () => {
    const ticket = {
      upload_url: "https://storage.example.com/upload",
      storage_path: "chapters/ch-1/documents/up-1/bylaws.pdf",
      document_id: "up-1",
    };
    const mockPost = vi.fn().mockResolvedValue({ data: ticket, error: null });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useRequestDocumentVersionUploadUrl(), {
      wrapper: createWrapper(queryClient, { POST: mockPost }),
    });

    const data = await result.current.mutateAsync({
      id: "doc-1",
      filename: "bylaws.pdf",
      content_type: "application/pdf",
      size_bytes: 10,
    });

    expect(mockPost).toHaveBeenCalledWith(
      "/v1/documents/{id}/version-upload-url",
      {
        params: { path: { id: "doc-1" } },
        body: {
          filename: "bylaws.pdf",
          content_type: "application/pdf",
          size_bytes: 10,
        },
      },
    );
    expect(data).toEqual(ticket);
    // Minting changes nothing, so nothing refetches.
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("throws the API's refusal of a version link", async () => {
    const refusal = { message: "Forbidden" };
    const mockPost = vi.fn().mockResolvedValue({ data: null, error: refusal });
    const { result } = renderHook(() => useRequestDocumentVersionUploadUrl(), {
      wrapper: createWrapper(queryClient, { POST: mockPost }),
    });
    await expect(
      result.current.mutateAsync({
        id: "doc-1",
        filename: "bylaws.pdf",
        content_type: "application/pdf",
      }),
    ).rejects.toEqual(refusal);
  });

  it("confirms with PUT on the document's file, and drops its signed links", async () => {
    const row = {
      id: "doc-1",
      storage_path: "chapters/ch-1/documents/up-1/v2.pdf",
    };
    const mockPut = vi.fn().mockResolvedValue({ data: row, error: null });
    // The open viewer's read, holding links to the file being replaced, and
    // another document's, which keeps its links.
    queryClient.setQueryData(["documents", "doc-1"], {
      downloadUrl: "https://storage.example.com/old",
    });
    queryClient.setQueryData(["documents", "doc-2"], {
      downloadUrl: "https://storage.example.com/other",
    });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    queryClient.setQueryData(["documents", "doc-1", "preview"], {
      state: "ready",
      url: "https://storage.example.com/old-copy",
    });
    const { result } = renderHook(() => useReplaceDocumentFile(), {
      wrapper: createWrapper(queryClient, { PUT: mockPut }),
    });

    await expect(
      result.current.mutateAsync({
        id: "doc-1",
        storage_path: row.storage_path,
        content_type: "application/pdf",
        byte_size: 10,
      }),
    ).resolves.toEqual(row);

    expect(mockPut).toHaveBeenCalledWith("/v1/documents/{id}/file", {
      params: { path: { id: "doc-1" } },
      body: {
        storage_path: row.storage_path,
        content_type: "application/pdf",
        byte_size: 10,
      },
    });
    expect(queryClient.getQueryData(["documents", "doc-1"])).toBeUndefined();
    expect(
      queryClient.getQueryData(["documents", "doc-1", "preview"]),
    ).toBeUndefined();
    expect(queryClient.getQueryData(["documents", "doc-2"])).toEqual({
      downloadUrl: "https://storage.example.com/other",
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["documents"] });
  });

  it("leaves the cache alone when the version is refused", async () => {
    const refusal = { message: "Conflict" };
    const mockPut = vi.fn().mockResolvedValue({ data: null, error: refusal });
    queryClient.setQueryData(["documents", "doc-1"], { downloadUrl: "x" });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useReplaceDocumentFile(), {
      wrapper: createWrapper(queryClient, { PUT: mockPut }),
    });
    await expect(
      result.current.mutateAsync({
        id: "doc-1",
        storage_path: "chapters/ch-1/documents/up-1/v2.pdf",
        content_type: "application/pdf",
      }),
    ).rejects.toEqual(refusal);
    expect(queryClient.getQueryData(["documents", "doc-1"])).toEqual({
      downloadUrl: "x",
    });
    expect(invalidateSpy).not.toHaveBeenCalled();
  });
});

describe("document folder mutations", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  // The page test mocks these three hooks away, so this file is the only place
  // the request shape and the invalidation key are actually observed.
  const chapterWrapper = (mockClient: unknown, chapterId = "chap-1") =>
    createHookWrapper({
      client: mockClient,
      queryClient,
      chapterId,
      displayName: "ChapterWrapper",
    });

  it("creates a folder through POST /v1/documents/folders", async () => {
    const mockPost = vi.fn().mockResolvedValue({ data: {}, error: null });
    const { result } = renderHook(() => useCreateDocumentFolder(), {
      wrapper: chapterWrapper({ POST: mockPost }),
    });

    await result.current.mutateAsync({ name: "Finance" });

    expect(mockPost).toHaveBeenCalledWith("/v1/documents/folders", {
      body: { name: "Finance" },
    });
  });

  it("splits id into the path and leaves the rest as the PATCH body", async () => {
    // `id` is part of the hook's argument for ergonomics but must not be sent
    // in the body — `UpdateDocumentFolderDto` accepts only name and sort_order.
    const mockPatch = vi.fn().mockResolvedValue({ data: {}, error: null });
    const { result } = renderHook(() => useUpdateDocumentFolder(), {
      wrapper: chapterWrapper({ PATCH: mockPatch }),
    });

    await result.current.mutateAsync({ id: "f-1", sort_order: 2 });

    expect(mockPatch).toHaveBeenCalledWith("/v1/documents/folders/{id}", {
      params: { path: { id: "f-1" } },
      body: { sort_order: 2 },
    });
  });

  it("renames or moves a file through PATCH /v1/documents/{id} (#5563)", async () => {
    const mockPatch = vi.fn().mockResolvedValue({ data: {}, error: null });
    const { result } = renderHook(() => useUpdateDocument(), {
      wrapper: chapterWrapper({ PATCH: mockPatch }),
    });

    await result.current.mutateAsync({ id: "d-1", title: "Bylaws 2026" });
    await result.current.mutateAsync({ id: "d-1", folder: null });

    expect(mockPatch).toHaveBeenNthCalledWith(1, "/v1/documents/{id}", {
      params: { path: { id: "d-1" } },
      body: { title: "Bylaws 2026" },
    });
    // `null` is No folder, sent as is.
    expect(mockPatch).toHaveBeenNthCalledWith(2, "/v1/documents/{id}", {
      params: { path: { id: "d-1" } },
      body: { folder: null },
    });
  });

  it("rejects with the API's refusal on a rename or move", async () => {
    const refusal = { statusCode: 409, message: "Rename it in Drive" };
    const mockPatch = vi.fn().mockResolvedValue({ data: null, error: refusal });
    const { result } = renderHook(() => useUpdateDocument(), {
      wrapper: chapterWrapper({ PATCH: mockPatch }),
    });

    await expect(
      result.current.mutateAsync({ id: "d-1", title: "x" }),
    ).rejects.toBe(refusal);
  });

  it("deletes a folder through DELETE /v1/documents/folders/{id}", async () => {
    const mockDelete = vi.fn().mockResolvedValue({ data: {}, error: null });
    const { result } = renderHook(() => useDeleteDocumentFolder(), {
      wrapper: chapterWrapper({ DELETE: mockDelete }),
    });

    await result.current.mutateAsync("f-1");

    expect(mockDelete).toHaveBeenCalledWith("/v1/documents/folders/{id}", {
      params: { path: { id: "f-1" } },
    });
  });

  it("throws the API error rather than resolving with it", async () => {
    // What makes the page's 409 handling possible: `mutateAsync` has to reject
    // with the error body so `errorCopy` can read its `message`.
    const mockPost = vi.fn().mockResolvedValue({
      data: undefined,
      error: { message: 'A folder named "Finance" already exists' },
    });
    const { result } = renderHook(() => useCreateDocumentFolder(), {
      wrapper: chapterWrapper({ POST: mockPost }),
    });

    await expect(
      result.current.mutateAsync({ name: "Finance" }),
    ).rejects.toMatchObject({
      message: 'A folder named "Finance" already exists',
    });
  });

  it("scopes invalidation to the active chapter, not every chapter (#784)", async () => {
    // The criterion #791 names explicitly. A revert to the bare ["documents"]
    // key that the sibling document mutations still use would pass every other
    // test in the repo, so this is the only thing standing in front of it.
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const mockPatch = vi.fn().mockResolvedValue({ data: {}, error: null });
    const { result } = renderHook(() => useUpdateDocumentFolder(), {
      wrapper: chapterWrapper({ PATCH: mockPatch }, "chap-7"),
    });

    await result.current.mutateAsync({ id: "f-1", name: "Charter" });

    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: ["documents", "chap-7"],
      }),
    );
  });

  it("invalidates the document lists too, not only the folder list", async () => {
    // A rename re-files documents server-side and a delete moves them to root,
    // so every cached row's `folder` value is stale the moment either settles.
    // Both live under the ["documents", chapterId] prefix, which is why one
    // non-exact invalidation covers them.
    const listKey = ["documents", "chap-1", "list", undefined, undefined];
    queryClient.setQueryData(listKey, [{ id: "doc-1", folder: "Governance" }]);
    const mockDelete = vi.fn().mockResolvedValue({ data: {}, error: null });
    const { result } = renderHook(() => useDeleteDocumentFolder(), {
      wrapper: chapterWrapper({ DELETE: mockDelete }),
    });

    await result.current.mutateAsync("f-1");

    await waitFor(() =>
      expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true),
    );
  });

  it("makes a folder inside another with inside_folder_id (#6605)", async () => {
    const made = folderRow("Rush / Flyers");
    const mockPost = vi.fn().mockResolvedValue({ data: made, error: null });
    const { result } = renderHook(() => useCreateDocumentFolder(), {
      wrapper: chapterWrapper({ POST: mockPost }),
    });

    await expect(
      result.current.mutateAsync({
        name: "Flyers",
        inside_folder_id: "f-rush",
      }),
    ).resolves.toBe(made);

    expect(mockPost).toHaveBeenCalledWith("/v1/documents/folders", {
      body: { name: "Flyers", inside_folder_id: "f-rush" },
    });
  });

  it("moves files through POST /v1/documents/move and re-reads the chapter's lists", async () => {
    const moved = [documentRow("Flyer", { folder: "Rush" })];
    const listKey = ["documents", "chap-1", "list", undefined, undefined];
    queryClient.setQueryData(listKey, [documentRow("Flyer")]);
    const mockPost = vi.fn().mockResolvedValue({ data: moved, error: null });
    const { result } = renderHook(() => useMoveDocuments(), {
      wrapper: chapterWrapper({ POST: mockPost }),
    });

    await expect(
      result.current.mutateAsync({
        document_ids: ["d-1", "d-2"],
        folder: "Rush",
      }),
    ).resolves.toBe(moved);
    // `null` is the top level, sent as is.
    await result.current.mutateAsync({ document_ids: ["d-1"], folder: null });

    expect(mockPost).toHaveBeenNthCalledWith(1, "/v1/documents/move", {
      body: { document_ids: ["d-1", "d-2"], folder: "Rush" },
    });
    expect(mockPost).toHaveBeenNthCalledWith(2, "/v1/documents/move", {
      body: { document_ids: ["d-1"], folder: null },
    });
    await waitFor(() =>
      expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true),
    );
  });

  it("rejects with the API's refusal when one file may not move", async () => {
    const refusal = { statusCode: 409, message: "Move it in Google Drive" };
    const mockPost = vi.fn().mockResolvedValue({ data: null, error: refusal });
    const { result } = renderHook(() => useMoveDocuments(), {
      wrapper: chapterWrapper({ POST: mockPost }),
    });

    await expect(
      result.current.mutateAsync({ document_ids: ["d-1"], folder: "Rush" }),
    ).rejects.toBe(refusal);
  });

  it("saves a folder's three lists through PUT /v1/documents/folders/{id}/access (#6605)", async () => {
    const saved = {
      folder: folderRow("Rush", {
        who_can_see: ["tier:officers"],
        can_edit: ["role:rush-chair"],
        can_manage: ["tier:officers"],
        my_level: "manage" as const,
      }),
      folders_inside_changed: 6,
      folders_inside_kept: 2,
    };
    const folderKey = ["documents", "chap-1", "folders"];
    queryClient.setQueryData(folderKey, []);
    const mockPut = vi.fn().mockResolvedValue({ data: saved, error: null });
    const { result } = renderHook(() => useSetFolderLevels(), {
      wrapper: chapterWrapper({ PUT: mockPut }),
    });

    await expect(
      result.current.mutateAsync({
        id: "f-rush",
        who_can_see: ["tier:officers"],
        can_edit: ["role:rush-chair"],
        can_manage: ["tier:officers"],
        include_folders_inside: true,
      }),
    ).resolves.toBe(saved);

    expect(mockPut).toHaveBeenCalledWith("/v1/documents/folders/{id}/access", {
      params: { path: { id: "f-rush" } },
      body: {
        who_can_see: ["tier:officers"],
        can_edit: ["role:rush-chair"],
        can_manage: ["tier:officers"],
        include_folders_inside: true,
      },
    });
    await waitFor(() =>
      expect(queryClient.getQueryState(folderKey)?.isInvalidated).toBe(true),
    );
  });

  it("re-reads the folders after a refused save, whose lists had changed", async () => {
    const refusal = { statusCode: 409, message: "These lists changed" };
    const folderKey = ["documents", "chap-1", "folders"];
    queryClient.setQueryData(folderKey, []);
    const mockPut = vi.fn().mockResolvedValue({ data: null, error: refusal });
    const { result } = renderHook(() => useSetFolderLevels(), {
      wrapper: chapterWrapper({ PUT: mockPut }),
    });

    await expect(
      result.current.mutateAsync({
        id: "f-rush",
        who_can_see: null,
        can_edit: [],
        can_manage: [],
      }),
    ).rejects.toBe(refusal);
    await waitFor(() =>
      expect(queryClient.getQueryState(folderKey)?.isInvalidated).toBe(true),
    );
  });
});

describe("document stars and pins (#3934)", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = createTestQueryClient();
  });

  it("withStar adds and removes an id without touching the other list", () => {
    const stars = { folder_ids: ["f1"], document_ids: ["d1"] };
    expect(withStar(stars, { kind: "folder", id: "f2" }, true)).toEqual({
      folder_ids: ["f1", "f2"],
      document_ids: ["d1"],
    });
    expect(withStar(stars, { kind: "document", id: "d1" }, false)).toEqual({
      folder_ids: ["f1"],
      document_ids: [],
    });
    expect(withStar(stars, { kind: "folder", id: "f1" }, true)).toEqual(stars);
  });

  it("reads the caller's stars", async () => {
    const mockGet = vi.fn().mockResolvedValue({
      data: { folder_ids: ["f1"], document_ids: [] },
      error: null,
    });
    const { result } = renderHook(() => useDocumentStars(), {
      wrapper: createWrapper(queryClient, { GET: mockGet }),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGet).toHaveBeenCalledWith("/v1/documents/stars", {
      signal: expect.any(AbortSignal),
    });
    expect(result.current.data).toEqual({
      folder_ids: ["f1"],
      document_ids: [],
    });
  });

  it("stars a folder with PUT and unstars a document with DELETE", async () => {
    const mockPut = vi.fn().mockResolvedValue({ error: null });
    const mockDelete = vi.fn().mockResolvedValue({ error: null });
    const mockGet = vi.fn().mockResolvedValue({
      data: { folder_ids: [], document_ids: [] },
      error: null,
    });
    const { result } = renderHook(() => useSetDocumentStar(), {
      wrapper: createWrapper(queryClient, {
        GET: mockGet,
        PUT: mockPut,
        DELETE: mockDelete,
      }),
    });

    await result.current.mutateAsync({
      target: { kind: "folder", id: "f1" },
      starred: true,
    });
    expect(mockPut).toHaveBeenCalledWith("/v1/documents/folders/{id}/star", {
      params: { path: { id: "f1" } },
    });

    await result.current.mutateAsync({
      target: { kind: "document", id: "d1" },
      starred: false,
    });
    expect(mockDelete).toHaveBeenCalledWith("/v1/documents/{id}/star", {
      params: { path: { id: "d1" } },
    });
  });

  it("marks a star at once, and re-reads the server when it refuses", async () => {
    let refuse: (value: unknown) => void = () => {};
    const mockPut = vi.fn(
      () =>
        new Promise((resolve) => {
          refuse = resolve;
        }),
    );
    const mockGet = vi
      .fn()
      .mockResolvedValueOnce({
        data: { folder_ids: [], document_ids: [] },
        error: null,
      })
      .mockResolvedValue({
        data: { folder_ids: ["f9"], document_ids: [] },
        error: null,
      });
    const { result } = renderHook(
      () => ({ stars: useDocumentStars(), star: useSetDocumentStar() }),
      { wrapper: createWrapper(queryClient, { PUT: mockPut, GET: mockGet }) },
    );
    await waitFor(() => expect(result.current.stars.isSuccess).toBe(true));

    const pending = result.current.star
      .mutateAsync({ target: { kind: "document", id: "d1" }, starred: true })
      .catch(() => undefined);
    await waitFor(() =>
      expect(result.current.stars.data).toEqual({
        folder_ids: [],
        document_ids: ["d1"],
      }),
    );

    refuse({ error: { message: "nope" } });
    await pending;
    // The server's answer, not a snapshot from before the tap.
    await waitFor(() =>
      expect(result.current.stars.data).toEqual({
        folder_ids: ["f9"],
        document_ids: [],
      }),
    );
  });

  it("re-reads the stars of the chapter the tap was made in", async () => {
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const mockPut = vi.fn().mockResolvedValue({ error: null });
    const { result } = renderHook(() => useSetDocumentStar(), {
      wrapper: createWrapper(queryClient, { PUT: mockPut, GET: vi.fn() }),
    });
    await result.current.mutateAsync({
      target: { kind: "folder", id: "f1" },
      starred: true,
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["documents", null, "stars"],
    });
  });

  it("re-reads the folder and document lists after a pin", async () => {
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const mockPut = vi.fn().mockResolvedValue({ error: null });
    const { result } = renderHook(() => useSetDocumentPin(), {
      wrapper: createWrapper(queryClient, { PUT: mockPut }),
    });
    await result.current.mutateAsync({
      target: { kind: "folder", id: "f1" },
      pinned: true,
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["documents", null],
    });
  });

  it("pins a document with PUT and unpins a folder with DELETE", async () => {
    const mockPut = vi.fn().mockResolvedValue({ error: null });
    const mockDelete = vi.fn().mockResolvedValue({ error: null });
    const { result } = renderHook(() => useSetDocumentPin(), {
      wrapper: createWrapper(queryClient, { PUT: mockPut, DELETE: mockDelete }),
    });

    await result.current.mutateAsync({
      target: { kind: "document", id: "d1" },
      pinned: true,
    });
    expect(mockPut).toHaveBeenCalledWith("/v1/documents/{id}/pin", {
      params: { path: { id: "d1" } },
    });

    await result.current.mutateAsync({
      target: { kind: "folder", id: "f1" },
      pinned: false,
    });
    expect(mockDelete).toHaveBeenCalledWith("/v1/documents/folders/{id}/pin", {
      params: { path: { id: "f1" } },
    });
  });
});

describe("a file the lists don't carry (#7680)", () => {
  const summaryKey = ["documents", "chapter-1", "summary"];
  const listKey = [
    "documents",
    "chapter-1",
    "list",
    "House",
    undefined,
    "true",
  ];
  const row = { ...documentRow("Chore chart", { folder: "House" }), id: "d1" };
  let queryClient: QueryClient;
  beforeEach(() => {
    queryClient = createTestQueryClient();
    queryClient.setQueryData(summaryKey, { folders: [], documents: [] });
    queryClient.setQueryData(listKey, [row]);
    queryClient.setQueryData(["documents", "d1"], {
      ...row,
      pinned_at: "2026-12-01T00:00:00Z",
      downloadUrl: "signed",
    });
  });
  const wrap = (client: unknown) =>
    createHookWrapper({ queryClient, client, chapterId: "chapter-1" });
  const answers = (data: unknown) => ({
    PUT: vi.fn().mockResolvedValue({ data }),
    PATCH: vi.fn().mockResolvedValue({ data }),
    DELETE: vi.fn().mockResolvedValue({ data }),
    GET: vi.fn(() => new Promise(() => undefined)),
  });

  it("joins Starred the moment it is starred, then reads the summary again", async () => {
    const { result } = renderHook(() => useSetDocumentStar(), {
      wrapper: wrap({
        ...answers(undefined),
        PUT: vi.fn(() => new Promise(() => undefined)),
      }),
    });
    result.current.mutate({
      target: { kind: "document", id: "d1" },
      starred: true,
    });
    await waitFor(() =>
      expect(queryClient.getQueryData(summaryKey)).toMatchObject({
        documents: [{ id: "d1" }],
      }),
    );
  });

  it("re-reads the summary once a file's star is saved", async () => {
    const { result } = renderHook(() => useSetDocumentStar(), {
      wrapper: wrap(answers(undefined)),
    });
    await result.current.mutateAsync({
      target: { kind: "document", id: "d1" },
      starred: true,
    });
    await waitFor(() =>
      expect(queryClient.getQueryState(summaryKey)!.isInvalidated).toBe(true),
    );
  });

  it("says a file is unpinned on its own page, keeping its open link", async () => {
    const { result } = renderHook(() => useSetDocumentPin(), {
      wrapper: wrap(answers({ ...row, pinned_at: null })),
    });
    await result.current.mutateAsync({
      target: { kind: "document", id: "d1" },
      pinned: false,
    });
    expect(queryClient.getQueryData(["documents", "d1"])).toMatchObject({
      pinned_at: null,
      downloadUrl: "signed",
    });
  });

  it("says a file's new name on its own page", async () => {
    const { result } = renderHook(() => useUpdateDocument(), {
      wrapper: wrap(answers({ ...row, title: "Chores" })),
    });
    await result.current.mutateAsync({ id: "d1", title: "Chores" });
    expect(queryClient.getQueryData(["documents", "d1"])).toMatchObject({
      title: "Chores",
      downloadUrl: "signed",
    });
  });

  it("finds it in a list that was read, and nowhere without one", () => {
    const wrapper = wrap(answers(undefined));
    const find = (id: string) =>
      renderHook(() => useHeldDocument(id), { wrapper }).result.current;
    expect(find("d1")).toMatchObject({ title: "Chore chart" });
    expect(find("gone")).toBeUndefined();
    expect(find("")).toBeUndefined();
  });

  it("answers a form's re-read with the summary's folders", async () => {
    const GET = vi.fn().mockResolvedValue({
      data: { folders: [{ id: "f1" }], documents: [] },
    });
    const { result } = renderHook(() => useRereadFolders(), {
      wrapper: wrap({ GET }),
    });
    expect(await result.current()).toEqual({ data: [{ id: "f1" }] });
    expect(GET.mock.calls[0]![0]).toBe("/v1/documents/summary");
  });

  it("says what a folder is called once it was renamed, and that one has gone", async () => {
    const folders = (names: object[]) => ({ folders: names, documents: [] });
    queryClient.setQueryData(summaryKey, folders([{ id: "f1", name: "Fees" }]));
    const GET = vi.fn().mockResolvedValue({
      data: folders([{ id: "f1", name: "Dues" }]),
    });
    const { result } = renderHook(() => useFolderNameNow(), {
      wrapper: wrap({ GET }),
    });
    await queryClient.invalidateQueries({ queryKey: summaryKey });
    expect(await result.current("f1")).toBe("Dues");
    expect(await result.current("f2")).toBeUndefined();
    expect(await result.current(null)).toBeNull();
  });

  it("goes by the folders already read when they can't be read again, and never calls one gone for that", async () => {
    const wrapper = wrap({
      GET: vi.fn().mockRejectedValue(new Error("offline")),
    });
    const { result } = renderHook(() => useFolderNameNow(), { wrapper });
    queryClient.setQueryData(summaryKey, {
      folders: [{ id: "f1", name: "Dues" }],
      documents: [],
    });
    await queryClient.invalidateQueries({ queryKey: summaryKey });
    expect(await result.current("f1")).toBe("Dues");
    queryClient.removeQueries({ queryKey: summaryKey });
    await expect(result.current("f1")).rejects.toThrow("offline");
  });
});

describe("documentAccessChoices (#5216)", () => {
  const data = {
    options: [{ entry: "tier:exec", kind: "tier", label: "Exec" }],
    always: ["tier:exec"],
  };

  it("offers a list once options load, keeping the caller's tiers", () => {
    const choices = documentAccessChoices({
      data,
      isSuccess: true,
      isError: false,
    });
    expect(choices.canLimit).toBe(true);
    expect(choices.optionsState).toBe("ready");
    expect(choices.locked).toEqual(["tier:exec"]);
  });

  it("keeps the field when a background refetch fails over good data", () => {
    const choices = documentAccessChoices({
      data,
      isSuccess: false,
      isError: true,
    });
    expect(choices.canLimit).toBe(true);
    expect(choices.optionsState).toBe("ready");
  });

  it("offers no list outside every tier, or before anything loads", () => {
    expect(
      documentAccessChoices({
        data: { options: [], always: null },
        isSuccess: true,
        isError: false,
      }).canLimit,
    ).toBe(false);
    const failed = documentAccessChoices({ isSuccess: false, isError: true });
    expect(failed.canLimit).toBe(false);
    expect(failed.optionsState).toBe("error");
    expect(
      documentAccessChoices({ isSuccess: false, isError: false }).optionsState,
    ).toBe("loading");
  });
});

describe("useDocumentChannelReach (#8187)", () => {
  const DOCUMENT_ID = "55555555-5555-4555-8555-555555555555";
  const CHANNEL_ID = "11111111-1111-4111-8111-111111111111";

  it("reads the channel reach for the document", async () => {
    const queryClient = createTestQueryClient();
    const mockGet = vi.fn().mockResolvedValue({
      data: { members: 9, cant_open: 2 },
      error: null,
    });
    const { result } = renderHook(
      () => useDocumentChannelReach(DOCUMENT_ID, CHANNEL_ID),
      { wrapper: createWrapper(queryClient, { GET: mockGet }) },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGet).toHaveBeenCalledWith("/v1/documents/{id}/channel-reach", {
      params: { path: { id: DOCUMENT_ID }, query: { channel_id: CHANNEL_ID } },
      signal: expect.any(AbortSignal),
    });
    expect(result.current.data).toEqual({ members: 9, cant_open: 2 });
  });

  it("asks nothing until both ids are set", () => {
    const queryClient = createTestQueryClient();
    const mockGet = vi.fn();
    renderHook(() => useDocumentChannelReach(DOCUMENT_ID, null), {
      wrapper: createWrapper(queryClient, { GET: mockGet }),
    });
    renderHook(() => useDocumentChannelReach(undefined, CHANNEL_ID), {
      wrapper: createWrapper(queryClient, { GET: mockGet }),
    });
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("surfaces the API's refusal as an error", async () => {
    const queryClient = createTestQueryClient();
    const mockGet = vi.fn().mockResolvedValue({
      data: undefined,
      error: { message: "Document not found" },
    });
    const { result } = renderHook(
      () => useDocumentChannelReach(DOCUMENT_ID, CHANNEL_ID),
      { wrapper: createWrapper(queryClient, { GET: mockGet }) },
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toEqual({ message: "Document not found" });
  });
});
