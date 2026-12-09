import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { uploadSummary, useResourceUploadQueue } from "./resource-upload";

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
    await act(() => result.current.start("Rush"));
    expect(sent).toEqual(["a@Rush", "b@Rush"]);
    expect(result.current.rows.map((row) => [row.state, row.reason])).toEqual([
      ["filed", null],
      ["refused", "That file type is not allowed."],
      ["refused", "Too large"],
    ]);
    expect(result.current.summary.line).toBe("Uploaded 1, 2 not uploaded");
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
    await act(() => result.current.start(null));
    expect(sent).toEqual(["b"]);
    expect(result.current.summary.line).toBe("Uploaded 1 file");
  });
});

describe("uploadSummary", () => {
  it("is not finished with nothing in it", () => {
    expect(uploadSummary([]).finished).toBe(false);
    expect(uploadSummary([]).line).toBeNull();
  });
});
