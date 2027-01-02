import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ResourceDocumentRow, ResourcesPlace } from "./resources-view";
import { documentRow, folderRow } from "./resources-fixtures";
import { starredOf, useResourceMenuState } from "./use-resource-menu";

/** Star and Rename in Google Drive on Resources' menu (#7900). */
function setup({ linkGoogle = false } = {}) {
  const setStar = { mutate: vi.fn() };
  const openPage = vi.fn();
  const sayFailed = vi.fn();
  const copyLink = vi.fn();
  const { result } = renderHook(() =>
    useResourceMenuState({
      linkGoogle,
      minutes: { byId: new Map(), settled: true } as never,
      setPin: { mutate: vi.fn() } as never,
      setStar: setStar as never,
      openPage,
      copyLink,
      toasts: { say: vi.fn(), sayFailed },
    }),
  );
  const jobs = {
    open: vi.fn(),
    download: vi.fn(),
    newVersion: vi.fn(),
    access: vi.fn(),
  };
  return { result, setStar, openPage, copyLink, sayFailed, jobs };
}

describe("useResourceMenuState, Star and Rename in Google Drive", () => {
  it("stars and unstars a file for the member, and says only a failure", () => {
    const { result, setStar, sayFailed, jobs } = setup();
    const doc = documentRow("Flyer") as ResourceDocumentRow;
    act(() => result.current.fileAction(doc, "star", jobs));
    expect(setStar.mutate).toHaveBeenCalledWith(
      { target: { kind: "document", id: doc.id }, starred: true },
      expect.any(Object),
    );
    act(() => result.current.fileAction(doc, "unstar", jobs));
    expect(setStar.mutate).toHaveBeenLastCalledWith(
      { target: { kind: "document", id: doc.id }, starred: false },
      expect.any(Object),
    );
    const handlers = setStar.mutate.mock.calls[0]![1] as {
      onError: (error: unknown) => void;
    };
    handlers.onError(new Error("offline"));
    expect(sayFailed).toHaveBeenCalledWith(
      "Couldn't change the star",
      expect.any(String),
    );
  });

  it("stars a folder", () => {
    const { result, setStar } = setup();
    const folder = folderRow("Rush");
    const place = { key: folder.name, folder } as unknown as ResourcesPlace;
    act(() =>
      result.current.folderAction(place, "star", {
        open: vi.fn(),
        uploadHere: vi.fn(),
        access: vi.fn(),
      }),
    );
    expect(setStar.mutate).toHaveBeenCalledWith(
      { target: { kind: "folder", id: folder.id }, starred: true },
      expect.any(Object),
    );
  });

  it("copies a folder's link by its id, so it still opens once renamed", () => {
    const { result, copyLink } = setup();
    const folder = { ...folderRow("Rush"), id: "f-rush" };
    const place = { key: folder.id, folder } as unknown as ResourcesPlace;
    act(() =>
      result.current.folderAction(place, "copy-link", {
        open: vi.fn(),
        uploadHere: vi.fn(),
        access: vi.fn(),
      }),
    );
    expect(copyLink).toHaveBeenCalledWith(
      expect.stringMatching(/\/documents\?folder=f-rush$/),
    );
  });

  it("opens a Drive file in Drive to rename it there", () => {
    const { result, openPage, jobs } = setup();
    const doc = documentRow("Bylaws", {
      drive_file_id: "d1",
      drive_url: "https://docs.google.com/document/d/1/edit",
    }) as ResourceDocumentRow;
    act(() => result.current.fileAction(doc, "rename-in-drive", jobs));
    expect(openPage).toHaveBeenCalledWith(
      "https://docs.google.com/document/d/1/edit",
    );
  });
});

describe("Google Drive, for a member with no Google account linked (#6598)", () => {
  const url = "https://docs.google.com/document/d/1/edit";
  const copy = documentRow("Bylaws", { drive_file_id: "d1", drive_url: url });
  const folder = folderRow("Chapter files", { drive_folder_id: "drive-top" });
  const place = { key: folder.name, folder } as unknown as ResourcesPlace;
  const folderJobs = { open: vi.fn(), uploadHere: vi.fn(), access: vi.fn() };

  it("asks for one before a copy of the chapter's folder, or the folder", () => {
    const { result, openPage, jobs } = setup({ linkGoogle: true });
    act(() => result.current.fileAction(copy, "open-in-drive", jobs));
    expect(result.current.shown.linkGoogle).toBe(true);
    act(() => result.current.close());
    expect(result.current.shown.linkGoogle).toBe(false);
    act(() => result.current.folderAction(place, "open-in-drive", folderJobs));
    expect(result.current.shown.linkGoogle).toBe(true);
    expect(openPage).not.toHaveBeenCalled();
  });

  it("opens a file added by its link, which Frapp doesn't share", () => {
    const { result, openPage, jobs } = setup({ linkGoogle: true });
    const linked = { ...copy, drive_link_status: "active" as const };
    act(() => result.current.fileAction(linked, "open-in-drive", jobs));
    expect(openPage).toHaveBeenCalledWith(url);
    expect(result.current.shown.linkGoogle).toBe(false);
  });

  it("opens both for everyone else", () => {
    const { result, openPage, jobs } = setup();
    act(() => result.current.fileAction(copy, "open-in-drive", jobs));
    act(() => result.current.folderAction(place, "open-in-drive", folderJobs));
    expect(openPage.mock.calls).toEqual([
      [url],
      ["https://drive.google.com/drive/folders/drive-top"],
    ]);
    expect(result.current.shown.linkGoogle).toBe(false);
  });
});

describe("starredOf", () => {
  it("is undefined until the stars load, then whether the target is among them", () => {
    const stars = { folder_ids: ["f1"], document_ids: ["d1"] };
    expect(
      starredOf(undefined, { kind: "document", id: "d1" }),
    ).toBeUndefined();
    expect(starredOf(stars, null)).toBeUndefined();
    expect(starredOf(stars, { kind: "document", id: "d1" })).toBe(true);
    expect(starredOf(stars, { kind: "folder", id: "d1" })).toBe(false);
    expect(starredOf(stars, { kind: "folder", id: "f1" })).toBe(true);
  });
});
