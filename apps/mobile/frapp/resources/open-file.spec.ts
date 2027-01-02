import { describe, expect, it } from "vitest";
import { MAX_VIEWER_BYTES } from "@/lib/pdf-viewer/read-file";
import { fileOpening, minutesOpeningRoute } from "./open-file";

function file(content_type: string | null, over: Record<string, unknown> = {}) {
  return {
    content_type,
    storage_path: "c/documents/x/file",
    meeting_id: null,
    byte_size: 1024,
    ...over,
  };
}

describe("what a tap on a file does on the phone (#7300)", () => {
  const drawsPdf = { drawsPdf: true };
  const noWebView = { drawsPdf: false };

  it("opens minutes on their meeting", () => {
    expect(fileOpening(file(null, { meeting_id: "m-1" }), drawsPdf)).toBe(
      "minutes",
    );
  });

  it("opens a PDF in the viewer when this build can draw one", () => {
    expect(fileOpening(file("application/pdf"), drawsPdf)).toBe("viewer");
    expect(
      fileOpening(file(null, { storage_path: "c/x/bylaws.pdf" }), drawsPdf),
    ).toBe("viewer");
  });

  it("hands a PDF to the share sheet on a build without the WebView", () => {
    expect(fileOpening(file("application/pdf"), noWebView)).toBe("share");
  });

  it("hands a PDF past the size cap to the share sheet", () => {
    const big = file("application/pdf", { byte_size: MAX_VIEWER_BYTES + 1 });
    expect(fileOpening(big, drawsPdf)).toBe("share");
    const atCap = file("application/pdf", { byte_size: MAX_VIEWER_BYTES });
    expect(fileOpening(atCap, drawsPdf)).toBe("viewer");
  });

  it("opens a photo in the viewer on any build: it needs no WebView", () => {
    expect(fileOpening(file("image/jpeg"), noWebView)).toBe("viewer");
    expect(fileOpening(file("image/png"), drawsPdf)).toBe("viewer");
  });

  it("opens an Office file in the viewer, however large it is, where a PDF can be drawn", () => {
    const sheet = file(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      { byte_size: MAX_VIEWER_BYTES + 1 },
    );
    expect(fileOpening(sheet, drawsPdf)).toBe("viewer");
    expect(fileOpening(sheet, noWebView)).toBe("share");
  });

  it("hands everything else to the share sheet", () => {
    expect(fileOpening(file("text/plain"), drawsPdf)).toBe("share");
    expect(fileOpening(file("image/svg+xml"), drawsPdf)).toBe("share");
  });
});

describe("minutesOpeningRoute", () => {
  it("opens the meeting's screen, the editor, or the minutes' own screen", () => {
    expect(
      minutesOpeningRoute({ kind: "event", eventId: "e-1", meetingId: "m-1" }),
    ).toBe("/event?id=e-1");
    expect(minutesOpeningRoute({ kind: "editor", meetingId: "m-1" })).toBe(
      "/minutes?id=m-1",
    );
    expect(minutesOpeningRoute({ kind: "today", meetingId: "m-1" })).toBe(
      "/meeting?id=m-1",
    );
  });
});
