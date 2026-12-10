import { act, create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AskSource } from "@repo/validation";

const state = vi.hoisted(() => ({
  documentUrl: null as string | null,
}));

vi.mock("@repo/hooks", () => ({
  selectDownloadUrl: (data: { downloadUrl?: string } | null) =>
    data?.downloadUrl ?? null,
  useDocumentDownloadUrl: () => ({
    mutateAsync: async () =>
      state.documentUrl ? { downloadUrl: state.documentUrl } : null,
  }),
  useFetchBackworkResource: () => async () => {
    throw new Error("gone");
  },
}));

import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useAskSourceOpener } from "./use-ask-source-opener";

type Opener = ReturnType<typeof useAskSourceOpener>;

const source = (target: AskSource["target"]): AskSource =>
  ({
    id: "s1",
    kind: "x",
    title: "t",
    detail: null,
    date: null,
    target,
  }) as AskSource;

function draw(
  leave?: () => void,
  openHere?: (source: AskSource) => boolean,
): { current: Opener } {
  const held = { current: undefined as unknown as Opener };
  function Probe() {
    held.current = useAskSourceOpener(leave, openHere);
    return null;
  }
  act(() => {
    create(<Probe />);
  });
  return held;
}

/**
 * Opening an Ask source on the phone, one rule for today's Ask sheet, a
 * posted answer and the new tree's Ask page (moved out of `components/` for
 * 3E5, #7366).
 */
describe("useAskSourceOpener", () => {
  const router = vi.mocked(useRouter)();
  beforeEach(() => {
    vi.clearAllMocks();
    state.documentUrl = null;
  });

  it("opens today's screen for a source, after leaving", async () => {
    const leave = vi.fn();
    const opener = draw(leave);
    await act(() =>
      opener.current.open("t1", source({ type: "meeting", meeting_id: "m1" })),
    );
    expect(leave).toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith("/minutes-details?id=m1");
  });

  it("lets the caller open its own screen, and opens today's for a source it doesn't", async () => {
    const openHere = vi.fn(
      (opened: AskSource) => opened.target?.type === "message",
    );
    const opener = draw(undefined, openHere);
    await act(() =>
      opener.current.open(
        "t1",
        source({ type: "message", channel_id: "c1", message_id: "m1" }),
      ),
    );
    expect(openHere).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
    await act(() =>
      opener.current.open("t1", source({ type: "meeting", meeting_id: "m1" })),
    );
    expect(router.push).toHaveBeenCalledWith("/minutes-details?id=m1");
  });

  it("opens one browser at a time, and names the source whose link is out", async () => {
    state.documentUrl = "https://files.example/doc";
    let finish: (() => void) | undefined;
    vi.mocked(WebBrowser.openBrowserAsync).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ type: "dismiss" } as never);
        }),
    );
    const opener = draw();
    const doc = source({ type: "document", document_id: "d1", page: null });
    let first: Promise<void> | undefined;
    await act(async () => {
      first = opener.current.open("t1", doc);
    });
    expect(opener.current.openingKey).toBe("t1:s1");
    await act(() => opener.current.open("t2", doc));
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish?.();
      await first;
    });
    expect(opener.current.openingKey).toBeNull();
  });

  it("opens a document's fresh link in the in-app browser", async () => {
    state.documentUrl = "https://files.example/doc";
    const opener = draw();
    await act(() =>
      opener.current.open(
        "t1",
        source({ type: "document", document_id: "d1", page: null }),
      ),
    );
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://files.example/doc",
    );
    expect(opener.current.failedOwner).toBeNull();
  });

  it("names the owner whose file didn't open", async () => {
    const opener = draw();
    await act(() =>
      opener.current.open(
        "t1",
        source({ type: "backwork", backwork_id: "b1" }),
      ),
    );
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
    expect(opener.current.failedOwner).toBe("t1");
    act(() => opener.current.clearNotice());
    expect(opener.current.failedOwner).toBeNull();
  });
});
