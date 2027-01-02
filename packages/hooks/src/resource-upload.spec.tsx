import { act, cleanup, renderHook } from "@testing-library/react";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dropAllKeptDrafts } from "./kept-drafts";
import {
  type UploadRowState,
  type UploadRun,
  uploadSummary,
  useResourceUploadQueue,
  useUploadsOfGoneFolders,
} from "./resource-upload";

afterEach(() => {
  cleanup();
  dropAllKeptDrafts();
});

describe("useResourceUploadQueue", () => {
  it("sends each waiting file in order and keeps a refusal's words on its row", async () => {
    const sent: string[] = [];
    const { result } = renderHook(() =>
      useResourceUploadQueue<string>(async (file, folder) => {
        sent.push(`${file}@${folder}`);
        return file === "b" ? "That file type is not allowed." : null;
      }, ""),
    );
    act(() =>
      result.current.add([
        { name: "a", file: "a" },
        { name: "b", file: "b" },
        { name: "c", file: "c", refusal: "Too large" },
      ]),
    );
    let run: UploadRun | null = null;
    await act(async () => {
      run = await result.current.start("Rush");
    });
    expect(sent).toEqual(["a@Rush", "b@Rush"]);
    expect(result.current.rows.map((row) => [row.state, row.reason])).toEqual([
      ["filed", null],
      ["refused", "That file type is not allowed."],
      ["refused", "Too large"],
    ]);
    expect(run).toEqual({ line: "Uploaded 1, 1 not uploaded", failed: true });
    // The send's refusal may be tried again; the type check's would only fail again.
    expect(result.current.summary.retryable).toBe(1);
  });

  it("leaves out a file taken off before it is sent", async () => {
    const sent: string[] = [];
    const { result } = renderHook(() =>
      useResourceUploadQueue<string>(async (file) => {
        sent.push(file);
        return null;
      }, ""),
    );
    act(() =>
      result.current.add([
        { name: "a", file: "a" },
        { name: "b", file: "b" },
      ]),
    );
    act(() => result.current.remove(result.current.rows[0]!.key));
    let run: UploadRun | null = null;
    await act(async () => {
      run = await result.current.start(null);
    });
    expect(sent).toEqual(["b"]);
    expect(run).toEqual({ line: "Uploaded 1 file", failed: false });
  });

  it("says so when none of them went up, and nothing when there was none to send", async () => {
    const { result } = renderHook(() =>
      useResourceUploadQueue<string>(async () => "Too slow", ""),
    );
    const start = async () => {
      let run: UploadRun | null = null;
      await act(async () => {
        run = await result.current.start(null);
      });
      return run;
    };
    expect(await start()).toBeNull();
    act(() =>
      result.current.add([
        { name: "a", file: "a" },
        { name: "b", file: "b" },
      ]),
    );
    expect(await start()).toEqual({
      line: "2 files not uploaded",
      failed: true,
    });
  });

  it("leaves out a waiting file taken off while the queue runs", async () => {
    const sent: string[] = [];
    let release: () => void = () => {};
    const { result } = renderHook(() =>
      useResourceUploadQueue<string>(async (file) => {
        sent.push(file);
        if (file === "a") await new Promise<void>((done) => (release = done));
        return null;
      }, ""),
    );
    act(() =>
      result.current.add([
        { name: "a", file: "a" },
        { name: "b", file: "b" },
      ]),
    );
    let run: Promise<UploadRun | null> = Promise.resolve(null);
    act(() => {
      run = result.current.start(null);
    });
    act(() => result.current.remove(result.current.rows[1]!.key));
    await act(async () => {
      release();
      await run;
    });
    expect(sent).toEqual(["a"]);
  });

  it("tries a refused file again with what its send handed back", async () => {
    const sent: string[] = [];
    const { result } = renderHook(() =>
      useResourceUploadQueue<string>(async (file) => {
        sent.push(file);
        return file === "photo"
          ? { reason: "Try again in a moment.", file: "photo+sent" }
          : null;
      }, ""),
    );
    act(() => result.current.add([{ name: "photo", file: "photo" }]));
    await act(async () => {
      await result.current.start(null);
    });
    await act(async () => {
      await result.current.start(null, { retry: true });
    });
    expect(sent).toEqual(["photo", "photo+sent"]);
    expect(result.current.rows[0]!.state).toBe("filed");
  });
});

describe("uploadSummary", () => {
  it("is not finished with nothing in it", () => {
    expect(uploadSummary([]).finished).toBe(false);
  });

  it("names its button by the files left, counting none before one is added (#9014)", () => {
    const row = (state: UploadRowState) => ({
      key: state,
      name: "a",
      file: "a",
      state,
      reason: null,
      retryable: false,
    });
    expect(uploadSummary([])).toMatchObject({
      button: "Upload",
      unmet: "No files yet",
    });
    expect(
      uploadSummary([row("filed"), row("sending"), row("waiting")]).button,
    ).toBe("Upload 2 files");
    // The last one on its way is still a file to upload.
    expect(uploadSummary([row("filed"), row("sending")])).toMatchObject({
      button: "Upload 1 file",
      unmet: null,
    });
    expect(uploadSummary([row("filed")]).button).toBe("Done");
  });
});

it("counts as unsaved while a picked file isn't up yet, and not for one it won't take", async () => {
  const answers: (string | null)[] = ["Too slow", null];
  const { result } = renderHook(() =>
    useResourceUploadQueue<string>(async () => answers.shift() ?? null, ""),
  );
  act(() =>
    result.current.add([{ name: "c", file: "c", refusal: "Too large" }]),
  );
  expect(hasUnsavedWork()).toBe(false);
  act(() => result.current.add([{ name: "a", file: "a" }]));
  expect(hasUnsavedWork()).toBe(true);
  await act(async () => void (await result.current.start(null)));
  // Refused, and Try again may still send it.
  expect(hasUnsavedWork()).toBe(true);
  await act(
    async () => void (await result.current.start(null, { retry: true })),
  );
  expect(hasUnsavedWork()).toBe(false);
});

describe("what was picked", () => {
  const open = (
    place: string,
    send: (file: string) => Promise<string | null> = async () => null,
  ) => renderHook(() => useResourceUploadQueue<string>(send, place));

  it("is there again when its form comes back, for the place it was picked for", () => {
    const first = open("House");
    act(() => first.result.current.add([{ name: "a", file: "a" }]));
    first.unmount();
    expect(hasUnsavedWork()).toBe(true);
    expect(open("Kitchen").result.current.rows).toEqual([]);
    const again = open("House");
    expect(again.result.current.rows.map((row) => row.name)).toEqual(["a"]);
    act(() => again.result.current.clear());
    expect(hasUnsavedWork()).toBe(false);
  });

  it("goes on sending with its form gone, and has each file's result when it comes back", async () => {
    let release: () => void = () => {};
    const first = open("House", async (file) => {
      if (file === "a") await new Promise<void>((done) => (release = done));
      return file === "b" ? "Too slow" : null;
    });
    act(() =>
      first.result.current.add(
        ["a", "b", "c"].map((name) => ({ name, file: name })),
      ),
    );
    let run: Promise<UploadRun | null> = Promise.resolve(null);
    act(() => {
      run = first.result.current.start(null);
    });
    first.unmount();
    const again = open("House");
    expect(again.result.current.sending).toBe(true);
    expect(again.result.current.rows.map((row) => row.state)).toEqual([
      "sending",
      "waiting",
      "waiting",
    ]);
    await act(async () => {
      release();
      await run;
    });
    expect(again.result.current.sending).toBe(false);
    expect(again.result.current.rows.map((row) => row.state)).toEqual([
      "filed",
      "refused",
      "filed",
    ]);
  });

  it("sends nothing more once the chapter or the account changes", async () => {
    const sent: string[] = [];
    let release: () => void = () => {};
    const { result } = open("House", async (file) => {
      sent.push(file);
      await new Promise<void>((done) => (release = done));
      return null;
    });
    act(() =>
      result.current.add(["a", "b"].map((name) => ({ name, file: name }))),
    );
    let run: Promise<UploadRun | null> = Promise.resolve(null);
    act(() => {
      run = result.current.start(null);
    });
    act(dropAllKeptDrafts);
    await act(async () => {
      release();
      // Nor is the chapter moved to told of the one that was on its way.
      expect(await run).toBeNull();
    });
    expect(sent).toEqual(["a"]);
  });

  const filed = (name: string) => ({ name, file: name });
  const names = (place: string) =>
    open(place).result.current.rows.map(({ name, state }) => [name, state]);

  it("hands a deleted folder's unsent files to where Upload opens without it", async () => {
    const picked = open("gone", async (file) => (file === "b" ? "No" : null));
    act(() => picked.result.current.add([filed("a"), filed("b")]));
    await act(async () => void (await picked.result.current.start("gone")));
    act(() => picked.result.current.add([filed("c")]));
    const top = open("");
    act(() => top.result.current.add([filed("d")]));
    const moved = vi.fn();
    const { rerender } = renderHook(
      (there: string[] | null) => useUploadsOfGoneFolders(there, "", moved),
      { initialProps: null as string[] | null },
    );
    rerender(["gone"]);
    expect(moved).not.toHaveBeenCalled();
    rerender(["other"]);
    expect(moved).toHaveBeenCalledExactlyOnceWith("gone", true);
    expect(names("")).toEqual([
      ["d", "waiting"],
      ["b", "waiting"],
      ["c", "waiting"],
    ]);
    expect(names("gone")).toEqual([]);
  });

  it("lets go of them for a member who may add a file nowhere", () => {
    const picked = open("gone");
    act(() => picked.result.current.add([filed("a")]));
    expect(hasUnsavedWork()).toBe(true);
    renderHook(() => useUploadsOfGoneFolders([], undefined, () => {}));
    expect(hasUnsavedWork()).toBe(false);
  });

  it("leaves them while they are sent, and hands on what is left after", async () => {
    let release: () => void = () => {};
    const { result } = open("gone", async () => {
      await new Promise<void>((done) => (release = done));
      return "That folder is gone";
    });
    act(() => result.current.add([filed("a")]));
    let run: Promise<UploadRun | null> = Promise.resolve(null);
    act(() => {
      run = result.current.start("gone");
    });
    renderHook(() => useUploadsOfGoneFolders([], "", () => {}));
    expect(names("")).toEqual([]);
    await act(async () => {
      release();
      expect(await run).toMatchObject({ failed: true });
    });
    expect(names("")).toEqual([["a", "waiting"]]);
  });
});
