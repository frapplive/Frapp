import { describe, expect, it } from "vitest";
import { VIEWER_LOADING, readViewerMessage, viewerReducer } from "./messages";

describe("the PDF viewer page's messages (#7300)", () => {
  it("reads the five the page sends, and nothing else", () => {
    expect(readViewerMessage('{"type":"ready"}')).toEqual({ type: "ready" });
    expect(readViewerMessage('{"type":"pages","pages":40}')).toEqual({
      type: "pages",
      pages: 40,
    });
    expect(readViewerMessage('{"type":"page","page":12}')).toEqual({
      type: "page",
      page: 12,
    });
    expect(readViewerMessage('{"type":"error","reason":"InvalidPDFException"}')).toEqual({
      type: "error",
      reason: "InvalidPDFException",
    });
    expect(readViewerMessage('{"type":"error"}')).toEqual({
      type: "error",
      reason: "unknown",
    });
    expect(readViewerMessage('{"type":"range","begin":0,"end":10}')).toEqual({
      type: "range",
      begin: 0,
      end: 10,
    });
    for (const [begin, end] of [[-1, 10], [10, 10], [10, 4], [1.5, 4], ['"0"', 4]]) {
      expect(
        readViewerMessage(`{"type":"range","begin":${begin},"end":${end}}`),
      ).toBeNull();
    }
    expect(readViewerMessage("not json")).toBeNull();
    expect(readViewerMessage('{"type":"navigate","url":"https://x"}')).toBeNull();
    expect(readViewerMessage('{"type":"pages","pages":0}')).toBeNull();
    expect(readViewerMessage('{"type":"page","page":1.5}')).toBeNull();
    expect(readViewerMessage("null")).toBeNull();
  });

  it("loads, shows the count and follows the page in view", () => {
    let state = VIEWER_LOADING;
    state = viewerReducer(state, { type: "ready" });
    expect(state).toEqual({ status: "loading" });
    // A page before the count means nothing yet.
    expect(viewerReducer(state, { type: "page", page: 3 })).toEqual(state);
    state = viewerReducer(state, { type: "pages", pages: 3 });
    expect(state).toEqual({ status: "shown", pages: 3, page: 1 });
    state = viewerReducer(state, { type: "page", page: 2 });
    expect(state).toEqual({ status: "shown", pages: 3, page: 2 });
    // Never past the last page.
    expect(viewerReducer(state, { type: "page", page: 9 })).toEqual({
      status: "shown",
      pages: 3,
      page: 3,
    });
  });

  it("stays failed once the file can't be drawn, whatever arrives after", () => {
    const failed = viewerReducer(VIEWER_LOADING, {
      type: "failed",
      reason: "download",
    });
    expect(failed).toEqual({ status: "failed", reason: "download" });
    expect(viewerReducer(failed, { type: "pages", pages: 2 })).toBe(failed);
    const shown = viewerReducer(VIEWER_LOADING, { type: "pages", pages: 2 });
    expect(viewerReducer(shown, { type: "error", reason: "terminated" })).toEqual({
      status: "failed",
      reason: "terminated",
    });
  });
});
