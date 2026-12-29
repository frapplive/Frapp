import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/observability/identified-posthog")
  >()),
  captureUiEvent: vi.fn(),
}));

import { captureUiEvent } from "@repo/observability/identified-posthog";
import { recordOpening } from "./file-opened";

/** How opening a file went (`file-opened`, #9236). */
describe("the record of a file's opening", () => {
  let at = 0;
  const open = () => {
    at = 1_000;
    return recordOpening(
      { way: "viewer", from: "documents", type: "pdf" },
      () => at,
    );
  };
  const sent = () =>
    vi.mocked(captureUiEvent).mock.calls.map(([event, facts]) => {
      expect(event).toBe("file-opened");
      return facts;
    });
  beforeEach(() => vi.clearAllMocks());

  it("says how long it took to show, and how large it is", () => {
    const record = open();
    record.sized(3_250_000);
    at = 2_400;
    record.shown();
    record.shown();
    expect(sent()).toEqual([
      {
        way: "viewer",
        from: "documents",
        type: "pdf",
        outcome: "shown",
        mb: 3.1,
        ms: 1_400,
        code: undefined,
      },
    ]);
  });

  it("says the member left before it came, and nothing when they left after", () => {
    const early = open();
    at = 8_000;
    early.left();
    early.shown();
    expect(sent()).toMatchObject([{ outcome: "left", ms: 7_000 }]);
    vi.clearAllMocks();
    const read = open();
    read.shown();
    read.left();
    expect(sent()).toMatchObject([{ outcome: "shown" }]);
  });

  it("counts from when it was asked for, where its copy was waited for first", () => {
    at = 5_000;
    recordOpening(
      { way: "viewer", from: "documents", type: "docx", since: 2_000 },
      () => at,
    ).shown();
    expect(sent()).toEqual([
      expect.objectContaining({ type: "docx", outcome: "shown", ms: 3_000 }),
    ]);
    expect(sent()[0]).not.toHaveProperty("since");
  });

  it("tells one that never showed from one lost while it was being read", () => {
    const never = open();
    never.failed("download");
    never.left();
    expect(sent()).toMatchObject([{ outcome: "failed", code: "download" }]);
    vi.clearAllMocks();
    const read = open();
    read.shown();
    read.failed("terminated");
    read.failed("piece");
    expect(sent()).toMatchObject([
      { outcome: "shown" },
      { outcome: "lost", code: "terminated" },
    ]);
  });

  it("sends a code, never a sentence, which could hold anything", () => {
    open().failed("InvalidPDFException");
    open().failed("bytes: could not read Chapter bylaws.pdf");
    expect(sent()).toMatchObject([
      { code: "InvalidPDFException" },
      { code: "other" },
    ]);
  });
});
