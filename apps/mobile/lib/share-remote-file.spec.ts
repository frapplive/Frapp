import * as FileSystem from "expo-file-system/legacy";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { downloadRemoteFile, forgetRemoteFiles } from "./share-remote-file";

const FILE = { key: "doc/1", url: "https://signed/a", name: "a.pdf" };
const PLACE = "file:///cache/documents/doc%2F1/";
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
