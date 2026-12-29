import { act, renderHook } from "@testing-library/react";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { describe, expect, it } from "vitest";
import { type UploadRowState, uploadSummary, useResourceUploadQueue } from "./resource-upload";

describe("useResourceUploadQueue", () => {
  it("sends each waiting file in order and keeps a refusal's words on its row", async () => {
    const sent: string[] = [];
    const { result } = renderHook(() =>
      useResourceUploadQueue<string>(async (file, folder) => {
        sent.push(`${file}@${folder}`);
        return file === "b" ? "That file type is not allowed." : null;
      }),
    );
    act(() =>
      result.current.add([
        { name: "a", file: "a" },
        { name: "b", file: "b" },
        { name: "c", file: "c", refusal: "Too large" },
      ]),
    );
    let line: string | null = null;
    await act(async () => {
      line = await result.current.start("Rush");
    });
    expect(sent).toEqual(["a@Rush", "b@Rush"]);
    expect(result.current.rows.map((row) => [row.state, row.reason])).toEqual([
      ["filed", null],
      ["refused", "That file type is not allowed."],
      ["refused", "Too large"],
    ]);
    expect(line).toBe("Uploaded 1, 1 not uploaded");
    // The send's refusal may be tried again; the type check's would only fail again.
    expect(result.current.summary.retryable).toBe(1);
  });

  it("leaves out a file taken off before it is sent", async () => {
    const sent: string[] = [];
    const { result } = renderHook(() =>
      useResourceUploadQueue<string>(async (file) => {
        sent.push(file);
        return null;
      }),
    );
    act(() => result.current.add([{ name: "a", file: "a" }, { name: "b", file: "b" }]));
    act(() => result.current.remove(result.current.rows[0]!.key));
    let line: string | null = null;
    await act(async () => {
      line = await result.current.start(null);
    });
    expect(sent).toEqual(["b"]);
    expect(line).toBe("Uploaded 1 file");
  });

  it("leaves out a waiting file taken off while the queue runs", async () => {
    const sent: string[] = [];
    let release: () => void = () => {};
    const { result } = renderHook(() =>
      useResourceUploadQueue<string>(async (file) => {
        sent.push(file);
        if (file === "a") await new Promise<void>((done) => (release = done));
        return null;
      }),
    );
    act(() => result.current.add([{ name: "a", file: "a" }, { name: "b", file: "b" }]));
    let run: Promise<string | null> = Promise.resolve(null);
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
        return file === "photo" ? { reason: "Try again in a moment.", file: "photo+sent" } : null;
      }),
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
    const row = (state: UploadRowState) => ({ key: state, name: "a", file: "a", state, reason: null, retryable: false });
    expect(uploadSummary([])).toMatchObject({ button: "Upload", unmet: "No files yet" });
    expect(uploadSummary([row("filed"), row("sending"), row("waiting")]).button).toBe("Upload 2 files");
    // The last one on its way is still a file to upload.
    expect(uploadSummary([row("filed"), row("sending")])).toMatchObject({ button: "Upload 1 file", unmet: null });
    expect(uploadSummary([row("filed")]).button).toBe("Done");
  });
});

it("counts as unsaved while a picked file isn't up yet, and not for one it won't take", async () => {
  const answers: (string | null)[] = ["Too slow", null];
  const { result } = renderHook(() =>
    useResourceUploadQueue<string>(async () => answers.shift() ?? null),
  );
  act(() => result.current.add([{ name: "c", file: "c", refusal: "Too large" }]));
  expect(hasUnsavedWork()).toBe(false);
  act(() => result.current.add([{ name: "a", file: "a" }]));
  expect(hasUnsavedWork()).toBe(true);
  await act(async () => void (await result.current.start(null)));
  // Refused, and Try again may still send it.
  expect(hasUnsavedWork()).toBe(true);
  await act(async () => void (await result.current.start(null, { retry: true })));
  expect(hasUnsavedWork()).toBe(false);
});
