import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MessageAttachment } from "@repo/hooks";

type Read = {
  data: MessageAttachment[] | undefined;
  isError: boolean;
  error: unknown;
  isFetching: boolean;
};

const state = vi.hoisted(() => ({
  read: null as unknown,
  /** What the next refetch brings. */
  next: undefined as unknown,
  refetches: 0,
  /** The read Save or share makes of its own. */
  readAgain: vi.fn(async (): Promise<unknown> => []),
  drawn: [] as { docId: string; url: string }[],
  pdf: null as {
    from: string;
    freshUrl: () => Promise<string | null>;
    onPage: (at: { page: number; pages: number } | null) => void;
    onRetry: () => void;
  } | null,
  toasts: [] as string[],
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useMessageAttachments: () => ({
    ...(state.read as Read),
    refetch: async () => {
      state.refetches += 1;
      const data = state.next ?? (state.read as Read).data;
      state.read = { ...(state.read as Read), data };
      return { data };
    },
  }),
  useFreshMessageAttachments: () => ({ mutateAsync: state.readAgain }),
}));
vi.mock("../resources/pdf-file", async () => {
  const { useEffect } = await import("react");
  return {
    FileSkeleton: () => null,
    PdfFile: (props: {
      docId: string;
      from: string;
      url: string;
      freshUrl: () => Promise<string | null>;
      onPage: () => void;
      onRetry: () => void;
    }) => {
      state.pdf = props;
      const { docId, url } = props;
      useEffect(() => {
        state.drawn.push({ docId, url });
      }, [docId, url]);
      return null;
    },
  };
});
vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureUiEvent: vi.fn(),
}));
vi.mock("@/lib/more/document-file", () => ({
  shareNamedFile: vi.fn(async () => true),
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    (message: { line: string }) => state.toasts.push(message.line),
  ),
}));

import { captureUiEvent } from "@repo/observability/identified-posthog";
import { shareNamedFile } from "@/lib/more/document-file";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { ChatFileScreen } from "./chat-file-screen";

const PDF = {
  id: "f1",
  message_id: "m1",
  filename: "Formal budget.pdf",
  content_type: "application/pdf",
  byte_size: 2048,
  download_url: "https://files.test/first",
} as MessageAttachment;
const linked = (download_url: string): MessageAttachment => ({
  ...PDF,
  download_url,
});

describe("a message's PDF, opened on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  const screen = () => (
    <FrappUi>
      <ChatFileScreen channelId="c1" messageId="m1" fileId="f1" />
    </FrappUi>
  );
  const draw = () =>
    act(async () => {
      tree = create(screen());
    });
  const redraw = () => act(async () => tree!.update(screen()));
  const share = () =>
    act(async () =>
      tree!.root
        .findAll(
          (node) =>
            (node.type as unknown) === "Pressable" &&
            node.props.accessibilityLabel === "Save or share",
        )[0]!
        .props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  const read = (over: Partial<Read>) => {
    state.read = {
      data: undefined,
      isError: false,
      error: null,
      isFetching: false,
      ...over,
    } satisfies Read;
  };

  beforeEach(() => {
    vi.mocked(shareNamedFile).mockClear();
    vi.mocked(captureUiEvent).mockClear();
    state.next = undefined;
    state.refetches = 0;
    state.drawn = [];
    state.toasts = [];
    read({ data: [PDF] });
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("draws the file under its name, and says which page is being read", async () => {
    await draw();
    expect(screenText(tree!)).toContain("Formal budget.pdf");
    expect(state.drawn).toEqual([
      { docId: "f1", url: "https://files.test/first" },
    ]);
    // The top stays put, so a long name gives way to the pages.
    const name = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Text" &&
        node.props.accessibilityRole === "header",
    )[0]!;
    expect(name.props.numberOfLines).toBe(2);
    act(() => state.pdf!.onPage({ page: 2, pages: 3 }));
    expect(screenText(tree!)).toContain("Page 2 of 3");
  });

  it("waits for a newer link that is on its way, then keeps the one it opened with", async () => {
    read({ data: [PDF], isFetching: true });
    await draw();
    expect(state.drawn).toEqual([]);
    read({ data: [linked("https://files.test/second")] });
    await redraw();
    read({ data: [linked("https://files.test/third")] });
    await redraw();
    expect(state.drawn.map(({ url }) => url)).toEqual([
      "https://files.test/second",
    ]);
  });

  it("tries again from a fresh link", async () => {
    await draw();
    state.next = [linked("https://files.test/fresh")];
    await act(async () => state.pdf!.onRetry());
    expect(state.drawn.map(({ url }) => url)).toEqual([
      "https://files.test/first",
      "https://files.test/fresh",
    ]);
  });

  it("hands the viewer a fresh link when it asks, or none for a file that's gone", async () => {
    await draw();
    expect(state.pdf!.from).toBe("chat");
    state.readAgain.mockResolvedValueOnce([linked("https://files.test/new")]);
    expect(await state.pdf!.freshUrl()).toBe("https://files.test/new");
    state.readAgain.mockResolvedValueOnce([]);
    expect(await state.pdf!.freshUrl()).toBeNull();
    // The file being read stays as it is.
    expect(state.drawn).toHaveLength(1);
  });

  it.each([
    ["left before its link came", {}, { outcome: "left" }],
    ["that is gone", { data: [] }, { outcome: "failed", code: "link" }],
    [
      "whose link couldn't be had",
      { isError: true, error: new Error("offline") },
      { outcome: "failed", code: "link" },
    ],
  ])("records a file %s", async (_, over, ended) => {
    read(over);
    await draw();
    act(() => tree!.unmount());
    tree = undefined;
    expect(vi.mocked(captureUiEvent).mock.calls).toEqual([
      [
        "file-opened",
        expect.objectContaining({
          way: "viewer",
          from: "chat",
          type: "pdf",
          ...ended,
        }),
      ],
    ]);
  });

  it("saves or shares it from a fresh link, and says so when it can't", async () => {
    await draw();
    state.readAgain.mockResolvedValue([linked("https://files.test/fresh")]);
    await share();
    expect(shareNamedFile).toHaveBeenCalledWith(
      {
        key: "f1",
        url: "https://files.test/fresh",
        fileName: "Formal budget.pdf",
        contentType: "application/pdf",
      },
      expect.any(Function),
    );
    expect(state.toasts).toEqual([]);
    vi.mocked(shareNamedFile).mockResolvedValueOnce(false);
    await share();
    expect(state.toasts).toEqual(["Couldn't download the file"]);
    // Offline the read fails at once, and the button is ready again.
    state.readAgain.mockRejectedValueOnce(new Error("offline"));
    await share();
    expect(state.toasts).toHaveLength(2);
    await share();
    expect(shareNamedFile).toHaveBeenCalledTimes(3);
  });

  it("says when the file is gone, and when it couldn't be read", async () => {
    read({ data: [] });
    await draw();
    expect(screenText(tree!)).toContain("This file isn't here");
    read({ isError: true, error: new Error("offline") });
    await redraw();
    expect(screenText(tree!)).toContain("The file didn't load");
    expect(state.drawn).toEqual([]);
  });
});
