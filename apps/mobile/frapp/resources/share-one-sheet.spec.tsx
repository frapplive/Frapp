import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/more/document-file", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/more/document-file")>()),
  shareDocumentFile: vi.fn(),
}));
vi.mock("@repo/ui/phone/toast", () => ({ errorToast: vi.fn() }));
vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/observability/identified-posthog")
  >()),
  captureUiEvent: vi.fn(),
}));

import * as expoRouter from "expo-router";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { errorToast } from "@repo/ui/phone/toast";
import { shareDocumentFile } from "@/lib/more/document-file";
import { useShareOneSheet } from "./share-one-sheet";

/** `vitest.setup.ts`'s: another screen over this one, and back. */
const { __blur: blur, __refocus: refocus } = expoRouter as unknown as {
  __blur: () => void;
  __refocus: () => void;
};

interface Asked {
  id: string;
  present: () => boolean;
  signal: AbortSignal;
  finish: (shared: boolean) => void;
}

/**
 * A file handed to the share sheet (#9236). On 2026-12-26 a member tapped
 * eleven files in four seconds; every one was downloaded whole, side by
 * side, and the PDF opened after them never came.
 */
describe("one file at a time on its way to the share sheet", () => {
  let tree: ReactTestRenderer | undefined;
  let share: ReturnType<typeof useShareOneSheet>;
  let asked: Asked[];
  const read = (id: string) =>
    vi.fn(async () => ({
      id,
      title: id,
      storage_path: `chapter-1/${id}.docx`,
      content_type: null,
      downloadUrl: `https://signed/${id}`,
    }));
  const tap = async (id: string, from = read(id)) => {
    await act(async () => share(id, from));
    return from;
  };
  const outcomes = () =>
    vi
      .mocked(captureUiEvent)
      .mock.calls.map(([, facts]) => [facts?.outcome, facts?.code]);

  beforeEach(() => {
    vi.clearAllMocks();
    asked = [];
    vi.mocked(shareDocumentFile).mockImplementation(
      (id, _payload, present, signal) =>
        new Promise((finish) =>
          asked.push({ id, present, signal: signal!, finish }),
        ),
    );
    function Screen() {
      share = useShareOneSheet("Couldn't get that file", "documents");
      return null;
    }
    act(() => {
      tree = create(<Screen />);
    });
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("stops the first file's download when another is tapped", async () => {
    await tap("one");
    await tap("two");
    expect(asked.map((file) => file.signal.aborted)).toEqual([true, false]);
    expect(asked[0]!.present()).toBe(false);
    await act(async () => asked[0]!.finish(false));
    expect(errorToast).not.toHaveBeenCalled();
    expect(asked[1]!.present()).toBe(true);
    await act(async () => asked[1]!.finish(true));
    expect(outcomes()).toEqual([
      ["left", undefined],
      ["shown", undefined],
    ]);
    expect(captureUiEvent).toHaveBeenLastCalledWith(
      "file-opened",
      expect.objectContaining({
        way: "share",
        from: "documents",
        type: "docx",
      }),
    );
  });

  it("never starts a download whose link came after a later tap", async () => {
    let arrive = () => {};
    const slow = vi.fn(
      () => new Promise<never>((done) => (arrive = () => done({} as never))),
    );
    await tap("one", slow);
    await tap("two");
    await act(async () => arrive());
    expect(asked.map((file) => file.id)).toEqual(["two"]);
  });

  it("goes on with a file tapped again while it is on its way", async () => {
    await tap("one");
    const again = await tap("one");
    expect(again).not.toHaveBeenCalled();
    expect(asked).toHaveLength(1);
    expect(asked[0]!.signal.aborted).toBe(false);
    // Once its sheet has been up, a tap asks for it afresh.
    asked[0]!.present();
    await act(async () => asked[0]!.finish(true));
    await tap("one");
    expect(asked).toHaveLength(2);
  });

  it("stops when another screen opens over its own, or its own goes", async () => {
    await tap("one");
    // Still mounted, under a folder or an open file.
    act(() => blur());
    expect(asked[0]!.signal.aborted).toBe(true);
    expect(asked[0]!.present()).toBe(false);
    act(() => refocus());
    await tap("two");
    act(() => tree!.unmount());
    expect(asked[1]!.signal.aborted).toBe(true);
    expect(asked[1]!.present()).toBe(false);
  });

  it("is one file across every screen, and another screen going leaves it alone", async () => {
    let backwork!: typeof share;
    function Backwork() {
      backwork = useShareOneSheet("Couldn't get that file", "backwork");
      return null;
    }
    let other!: ReactTestRenderer;
    act(() => {
      other = create(<Backwork />);
    });
    await tap("one");
    await act(async () => backwork("two", read("two")));
    expect(asked.map((file) => file.signal.aborted)).toEqual([true, false]);
    await tap("three");
    act(() => other.unmount());
    expect(asked.map((file) => file.signal.aborted)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("says a file couldn't be had, and what went wrong", async () => {
    await tap("one");
    await act(async () => asked[0]!.finish(false));
    expect(errorToast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Couldn't get that file" }),
    );
    await tap(
      "two",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    expect(errorToast).toHaveBeenCalledTimes(2);
    expect(outcomes()).toEqual([
      ["failed", "download"],
      ["failed", "link"],
    ]);
  });
});
