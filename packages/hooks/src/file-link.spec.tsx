import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBackworkFileLink, useFileLink } from "./file-link";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

/** What an open file is drawn from, on web and on the phone (#3889). */
describe("useFileLink", () => {
  const PDF = {
    id: "bylaws",
    content_type: "application/pdf",
    storage_path: "c/bylaws.pdf",
  };
  const SHEET = {
    id: "budget",
    content_type:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    storage_path: "c/budget.xlsx",
  };
  const NOTES = {
    id: "notes",
    content_type: "text/plain",
    storage_path: "c/notes.txt",
  };

  const GET = vi.fn();
  let queryClient = createTestQueryClient();
  const answers = (...data: unknown[]) => {
    for (const one of data) GET.mockResolvedValueOnce({ data: one });
  };
  const open = (
    doc: Parameters<typeof useFileLink>[0],
    options?: { draws: boolean },
  ) =>
    renderHook(() => useFileLink(doc, options), {
      wrapper: createHookWrapper({
        queryClient,
        client: { GET },
      }),
    });
  const asked = () => GET.mock.calls.map(([path]) => path);

  beforeEach(() => {
    GET.mockReset();
    queryClient = createTestQueryClient();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => vi.useRealTimers());

  it("draws a PDF from its own link", async () => {
    answers({ downloadUrl: "https://signed/own" });
    const { result } = open(PDF);
    expect(result.current).toMatchObject({
      as: "pdf",
      copied: false,
      stands: "coming",
    });
    await waitFor(() => expect(result.current.url).toBe("https://signed/own"));
    expect(result.current.stands).toBe("here");
    expect(asked()).toEqual(["/v1/documents/{id}"]);
  });

  it("draws an Office file from its PDF copy, asking until it is made, then no more", async () => {
    answers(
      { state: "converting", url: null },
      { state: "converting", url: null },
      { state: "ready", url: "https://signed/copy" },
    );
    const { result } = open(SHEET);
    await waitFor(() => expect(GET).toHaveBeenCalledTimes(1));
    expect(result.current).toMatchObject({
      as: "pdf",
      copied: true,
      stands: "coming",
      url: null,
    });
    await act(() => vi.advanceTimersByTimeAsync(2_100));
    expect(result.current).toMatchObject({
      stands: "here",
      url: "https://signed/copy",
    });
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(asked()).toEqual(Array(3).fill("/v1/documents/{id}/preview"));
  });

  it("gives an Office file with no copy the notice, and doesn't ask again", async () => {
    answers({ state: "none", url: null });
    const { result } = open(SHEET);
    await waitFor(() => expect(result.current.as).toBe("none"));
    expect(result.current).toMatchObject({ stands: "no-copy", failed: false });
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(GET).toHaveBeenCalledTimes(1);
  });

  it("says a copy that couldn't be made failed, and gets one on trying again", async () => {
    answers(
      { state: "failed", url: null },
      { state: "ready", url: "https://signed/copy" },
    );
    const { result } = open(SHEET);
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current).toMatchObject({ as: "pdf", stands: "failed" });
    await act(async () => void (await result.current.refetch()));
    await waitFor(() => expect(result.current.url).toBe("https://signed/copy"));
    expect(result.current.failed).toBe(false);
  });

  it("waits on a new answer when a file whose copy failed is opened again", async () => {
    answers({ state: "failed", url: null });
    const first = open(SHEET);
    await waitFor(() => expect(first.result.current.failed).toBe(true));
    first.unmount();

    answers({ state: "ready", url: "https://signed/copy" });
    const { result } = open(SHEET);
    expect(result.current).toMatchObject({ failed: false, stands: "coming" });
    await waitFor(() => expect(result.current.stands).toBe("here"));
  });

  it("stops asking when an ask fails, until Try again", async () => {
    answers({ state: "converting", url: null });
    GET.mockResolvedValue({ error: { statusCode: 403, message: "no" } });
    const { result } = open(SHEET);
    await act(() => vi.advanceTimersByTimeAsync(1_100));
    await waitFor(() => expect(result.current.stands).toBe("failed"));
    expect(result.current.error).toMatchObject({ statusCode: 403 });
    const before = GET.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(GET).toHaveBeenCalledTimes(before);

    let answer!: (one: unknown) => void;
    GET.mockReturnValue(new Promise((done) => (answer = done)));
    act(() => void result.current.refetch());
    // Still the card, with its button busy; an asking of its own to the record.
    await waitFor(() => expect(result.current.isFetching).toBe(true));
    expect(result.current).toMatchObject({ failed: true, stands: "coming" });
    await act(async () =>
      answer({ data: { state: "ready", url: "https://signed/copy" } }),
    );
    await waitFor(() => expect(result.current.stands).toBe("here"));
  });

  it("gets a newly signed link to the copy, never to the file itself", async () => {
    answers(
      { state: "ready", url: "https://signed/copy" },
      { state: "ready", url: "https://signed/copy-2" },
    );
    const { result } = open(SHEET);
    await waitFor(() => expect(result.current.stands).toBe("here"));
    await expect(result.current.freshUrl()).resolves.toBe(
      "https://signed/copy-2",
    );
  });

  it("asks for nothing for a file it can't draw, one this device won't, or none yet", () => {
    for (const { result } of [
      open(NOTES),
      open(SHEET, { draws: false }),
      open(PDF, { draws: false }),
      open(null),
    ]) {
      expect(result.current).toMatchObject({ as: "none", stands: "here" });
    }
    expect(GET).not.toHaveBeenCalled();
  });
});

/** A Backwork file is read from its own route, and Frapp makes no copies of it. */
describe("useBackworkFileLink", () => {
  const GET = vi.fn();
  const open = (storage_path: string) =>
    renderHook(() => useBackworkFileLink({ id: "bw-1", storage_path }), {
      wrapper: createHookWrapper({
        queryClient: createTestQueryClient(),
        client: { GET },
      }),
    });
  beforeEach(() => void GET.mockReset());

  it("draws a PDF from its own link, and gets a new one when asked", async () => {
    GET.mockResolvedValueOnce({ data: { downloadUrl: "https://signed/one" } });
    GET.mockResolvedValueOnce({ data: { downloadUrl: "https://signed/two" } });
    const { result } = open("c/midterm.pdf");
    expect(result.current).toMatchObject({ as: "pdf", stands: "coming" });
    await waitFor(() => expect(result.current.url).toBe("https://signed/one"));
    expect(result.current).toMatchObject({ copied: false, stands: "here" });
    await expect(result.current.freshUrl()).resolves.toBe("https://signed/two");
    expect(GET.mock.calls.map(([path]) => path)).toEqual(
      Array(2).fill("/v1/backwork/{id}"),
    );
  });

  it("says a link that couldn't be had failed", async () => {
    GET.mockResolvedValue({ error: { statusCode: 403, message: "no" } });
    const { result } = open("c/midterm.pdf");
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current).toMatchObject({ stands: "failed", url: null });
  });

  it("asks for nothing for an Office file, which it has no copy to draw", () => {
    const { result } = open("c/notes.docx");
    expect(result.current).toMatchObject({ as: "none", stands: "here" });
    expect(GET).not.toHaveBeenCalled();
  });
});
