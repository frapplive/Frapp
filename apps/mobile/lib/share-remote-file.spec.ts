import * as FileSystem from "expo-file-system/legacy";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { shareDocumentFile } from "./more/document-file";
import {
  downloadRemoteFile,
  forgetRemoteFiles,
  shareRemoteFile,
} from "./share-remote-file";

const FILE = { key: "doc/1", url: "https://signed/a", name: "a.pdf" };
const PLACE = "file:///cache/documents/doc%2F1/";
const ARRIVING = expect.stringMatching(/\/documents\/doc%2F1\/\d+\.part$/);
const download = vi.mocked(FileSystem.downloadAsync);
const asTask = vi.mocked(FileSystem.createDownloadResumable);

/** The phone's own download, which ends when it is told to stop. */
function slowDownload() {
  let stop = () => {};
  const cancelAsync = vi.fn(async () => stop());
  asTask.mockReturnValueOnce({
    downloadAsync: () => new Promise((done) => (stop = () => done(undefined))),
    cancelAsync,
  } as never);
  return cancelAsync;
}

describe("downloading a member's file (#9236)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("asks for only the bytes wanted, sent as they are", async () => {
    download.mockResolvedValueOnce({
      uri: `${PLACE}a.pdf`,
      status: 206,
      headers: { "Content-Range": "bytes 0-99/900" },
      mimeType: null,
    });
    await expect(
      downloadRemoteFile(FILE, "documents", { range: { begin: 0, end: 100 } }),
    ).resolves.toMatchObject({ uri: `${PLACE}a.pdf`, partial: true });
    expect(download.mock.lastCall![2]).toMatchObject({
      headers: { Range: "bytes=0-99", "Accept-Encoding": "identity" },
    });
  });

  it("says when a server sent the whole file instead", async () => {
    await expect(
      downloadRemoteFile(FILE, "documents", { range: { begin: 0, end: 100 } }),
    ).resolves.toMatchObject({ partial: false });
  });

  it("puts a file in its place only once it is all here, leaving one being read alone", async () => {
    await downloadRemoteFile(FILE, "documents");
    expect(download).toHaveBeenCalledWith(
      FILE.url,
      ARRIVING,
      expect.anything(),
    );
    expect(FileSystem.moveAsync).toHaveBeenCalledWith({
      from: download.mock.lastCall![1],
      to: `${PLACE}a.pdf`,
    });
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
    vi.clearAllMocks();
    download.mockRejectedValueOnce(new Error("The connection dropped"));
    await expect(downloadRemoteFile(FILE, "documents")).resolves.toBeNull();
    expect(FileSystem.moveAsync).not.toHaveBeenCalled();
    expect(FileSystem.deleteAsync).toHaveBeenCalledExactlyOnceWith(ARRIVING, {
      idempotent: true,
    });
  });

  it("tells a server that refused from a connection that dropped", async () => {
    const refused = vi.fn();
    download.mockRejectedValueOnce(new Error("The connection dropped"));
    await downloadRemoteFile(FILE, "documents", { refused });
    expect(refused).not.toHaveBeenCalled();
    download.mockResolvedValueOnce({
      uri: `${PLACE}1.part`,
      status: 400,
      headers: {},
      mimeType: null,
    });
    await expect(
      downloadRemoteFile(FILE, "documents", { refused }),
    ).resolves.toBeNull();
    expect(refused).toHaveBeenCalledTimes(1);
  });

  it("refuses part of a file nobody asked for in part", async () => {
    download.mockResolvedValueOnce({
      uri: `${PLACE}a.pdf`,
      status: 206,
      headers: {},
      mimeType: null,
    });
    await expect(downloadRemoteFile(FILE, "documents")).resolves.toBeNull();
    expect(FileSystem.deleteAsync).toHaveBeenCalled();
  });

  it("stops the phone's own download when the caller moves on", async () => {
    const cancelAsync = slowDownload();
    const leaving = new AbortController();
    const saved = downloadRemoteFile(FILE, "documents", {
      signal: leaving.signal,
    });
    await vi.waitFor(() => expect(asTask).toHaveBeenCalledTimes(1));
    expect(cancelAsync).not.toHaveBeenCalled();
    leaving.abort();
    await expect(saved).resolves.toBeNull();
    expect(cancelAsync).toHaveBeenCalled();
  });

  it.each([
    [
      "shareRemoteFile",
      (signal: AbortSignal) =>
        shareRemoteFile(
          { ...FILE, mimeType: null },
          { folder: "documents", dialogTitle: "a", signal },
        ),
    ],
    [
      "shareDocumentFile",
      (signal: AbortSignal) =>
        shareDocumentFile(
          "doc/1",
          {
            title: "a",
            storage_path: "chapter-1/a.pdf",
            content_type: "application/pdf",
            downloadUrl: FILE.url,
          },
          () => true,
          signal,
        ),
    ],
  ])("%s stops its download too", async (_name, share) => {
    const cancelAsync = slowDownload();
    const leaving = new AbortController();
    const shared = share(leaving.signal);
    await vi.waitFor(() => expect(asTask).toHaveBeenCalledTimes(1));
    leaving.abort();
    await expect(shared).resolves.toBe(false);
    expect(cancelAsync).toHaveBeenCalled();
  });

  it("starts nothing for a caller that has already moved on", async () => {
    const leaving = new AbortController();
    leaving.abort();
    await expect(
      downloadRemoteFile(FILE, "documents", { signal: leaving.signal }),
    ).resolves.toBeNull();
    expect(asTask).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it("hands over one that finished before the caller moved on", async () => {
    const leaving = new AbortController();
    await expect(
      downloadRemoteFile(FILE, "documents", { signal: leaving.signal }),
    ).resolves.toMatchObject({ uri: `${PLACE}a.pdf` });
    leaving.abort();
  });

  it("drops what it kept for a file", async () => {
    await forgetRemoteFiles("documents", "doc/1");
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(PLACE, {
      idempotent: true,
    });
  });
});
