import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatActionContext } from "@repo/chat-core/chat-client";
import { stubOutbox } from "@repo/chat-core/test/outbox-stub";
import {
  attached,
  failingOnline,
  refused,
} from "@repo/chat-core/test/staged-file";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatDayTime } from "@repo/formatting";
import { RESOURCES_WORDS, type MessageAttachment } from "@repo/hooks";
import {
  COMPOSER_WORDS,
  CONTROL_WORDS,
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
  PHOTOS_COPY,
} from "@repo/validation";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { sendingFiles } from "@/lib/chat/sending-files";
import { stagedFiles } from "@/lib/chat/staged-files";
import { MessageAttachments } from "./message-files";
import { FileDidntArrive } from "../ui/pdf-pieces";
import { fileAt } from "./photo-viewer";
import { type PickedFile, pickInto } from "@/tests/picked-files";

/**
 * A message's photos open in the photo viewer (R15Messages, "A photo opened
 * large"), with Download beside the close (#6770) and Reply and Go to
 * message under its "..." (#8280): the arrows and the arrow keys step and
 * wrap, Escape closes, and Download is the signed URL.
 */
const attachments = vi.hoisted(() => ({
  isPending: false,
  data: [] as MessageAttachment[],
  /** What the next refetch brings. */
  next: null as MessageAttachment[] | null,
  isError: false,
}));
const pdf = vi.hoisted(() => ({
  openPdf: vi.fn<(url: string, options: object) => Promise<object>>(
    async () => ({
      doc: { numPages: 2 },
      sizes: [
        { width: 612, height: 792 },
        { width: 612, height: 792 },
      ],
      rest: null,
    }),
  ),
  drawPdfPage: () => ({ done: Promise.resolve(), cancel: () => undefined }),
  destroyPdf: async () => undefined,
  releaseCanvas: () => undefined,
}));
vi.mock("../ui/pdf", () => pdf);
const network = vi.hoisted(() => ({ isOffline: false }));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => network,
}));
vi.mock("@repo/observability/identified-posthog", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/observability/identified-posthog")
  >()),
  captureUiEvent: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMessageAttachments: () => ({
    isPending: attachments.isPending,
    isFetching: false,
    isPaused: false,
    isError: attachments.isError,
    data: attachments.data,
    refetch: async () => {
      attachments.data = attachments.next ?? attachments.data;
      attachments.next = null;
      return { data: attachments.data };
    },
  }),
}));

function photo(id: string, filename: string): MessageAttachment {
  return {
    id,
    filename,
    content_type: "image/jpeg",
    download_url: `https://signed.test/${id}?token=abc`,
    preview_url: `https://signed.test/${id}-preview`,
    byte_size: 1000,
    width: 800,
    height: 600,
  } as MessageAttachment;
}

const message = {
  id: "m1",
  channel_id: "c1",
  attachment_count: 3,
  created_at: "2026-11-28T18:40:00Z",
} as ChatMessage;

const sender = { name: "Tess Vaughn", src: null, tint: null };

function renderFiles() {
  return render(
    <MessageAttachments message={message} confirmed sender={sender} />,
  );
}

afterEach(() => {
  cleanup();
});

/** What its sender has of it, until the server's own are read (#9543). */
describe("the sender's own files", () => {
  const going = {
    ...message,
    client_message_id: "cm1",
    content: "",
    _status: "pending",
    _uploading: true,
  } as ChatMessage;
  const ctx = {
    queryClient: new QueryClient(),
    apiClient: {
      POST: async () => ({
        data: { message: { ...message, client_message_id: "cm1" } },
        response: { status: 201 },
      }),
    },
    userId: "user-1",
    outbox: stubOutbox(),
    net: { isOffline: () => false, subscribe: () => () => undefined },
  } as unknown as ChatActionContext;

  /** Sends these while they are still going up. */
  async function send(...picked: PickedFile[]) {
    const files = pickInto("c1", ...picked);
    await sendingFiles.send(ctx, "c1", {
      channelId: "c1",
      content: "",
      clientMessageId: "cm1",
    });
    return files;
  }
  const show = (
    entry: ChatMessage,
    {
      confirmed = false,
      onRetry = vi.fn(),
    }: { confirmed?: boolean; onRetry?: () => void } = {},
  ) => (
    <MessageAttachments
      message={entry}
      confirmed={confirmed}
      sender={sender}
      onRetry={onRetry}
    />
  );
  const pictures = (view: ReturnType<typeof render>) =>
    Array.from(view.container.querySelectorAll("img"), (img) =>
      img.getAttribute("src"),
    );

  beforeEach(() => {
    attachments.isPending = true;
    attachments.data = [];
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    attachments.isPending = false;
    network.isOffline = false;
    stagedFiles.dropAll();
  });

  it("draws each where it will stand, with its own ring and a video's length", async () => {
    const [one] = await send(
      ["one.png", "image/png"],
      ["clip.mp4", "video/mp4"],
      ["dues.pdf", "application/pdf"],
    );
    const view = render(show(going));
    expect(pictures(view)).toEqual(["blob:one.png", "blob:clip.mp4"]);
    expect(screen.getByText("0:42")).toBeInTheDocument();
    expect(screen.getByText("dues.pdf")).toBeInTheDocument();
    expect(screen.getByText("2 KB")).toBeInTheDocument();
    expect(screen.getAllByRole("progressbar")).toHaveLength(3);
    act(() => one!.run().given[0](0.4));
    expect(screen.getAllByRole("progressbar")[0]).toHaveAttribute(
      "aria-valuenow",
      "40",
    );
    // One that is in loses its ring while the rest go on.
    await act(() => one!.settle(attached("one.png")));
    expect(screen.getAllByRole("progressbar")).toHaveLength(2);

    // With no connection they wait, and no ring stands still.
    network.isOffline = true;
    view.rerender(show({ ...going }));
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("offers a retry on the one that failed, which sends the message again", async () => {
    const [one, two] = await send(
      ["one.png", "image/png"],
      ["two.png", "image/png"],
    );
    const onRetry = vi.fn();
    const entry = { ...going, attachment_count: 2, _status: "failed" } as const;
    render(show(entry, { onRetry }));
    await act(() => one!.settle(attached("one.png")));
    await act(() =>
      failingOnline(() => two!.settle(refused("No connection", true))),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: COMPOSER_WORDS.uploadFailed("two.png"),
      }),
    );
    expect(onRetry).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole("button", {
        name: COMPOSER_WORDS.uploadFailed("one.png"),
      }),
    ).toBeNull();
  });

  it("draws a lone picture at its own shape from the start", async () => {
    await send(["one.png", "image/png", { width: 1600, height: 900 }]);
    const view = render(show({ ...going, attachment_count: 1 }));
    const tile = view.container
      .querySelector("img")!
      .closest<HTMLElement>("[style]");
    expect(tile?.style.aspectRatio).toBe("1.77778 / 1");
  });

  it("draws nothing for files that went with the tab they were picked in", () => {
    const view = render(
      show({
        ...going,
        attachment_count: 2,
        _status: "failed",
        _final: true,
        _uploading: undefined,
      }),
    );
    expect(view.container).toBeEmptyDOMElement();
  });

  it("still draws them once it is sent, and never fetches the photo back", async () => {
    const [one] = await send(["one.png", "image/png"]);
    await act(() => one!.settle(attached("one.png")));
    const entry = { ...going, attachment_count: 1, _status: "confirmed" };
    const sent = entry as ChatMessage;
    const view = render(show(sent, { confirmed: true }));
    expect(pictures(view)).toEqual(["blob:one.png"]);
    attachments.isPending = false;
    attachments.data = [{ ...photo("p1", "one.png"), byte_size: 1 }];
    view.rerender(show(sent, { confirmed: true }));
    expect(pictures(view)).toEqual(["blob:one.png"]);
    expect(
      screen.getByRole("button", { name: MESSAGE_WORDS.openPhoto("one.png") }),
    ).toBeInTheDocument();
  });

  it("holds their places in a tab that doesn't have them", () => {
    const view = render(show({ ...going, client_message_id: "elsewhere" }));
    expect(pictures(view)).toEqual([]);
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});

describe("MessageFiles' photo viewer", () => {
  it("opens the pressed photo with who sent it, its place, and Download", async () => {
    attachments.data = [
      photo("p1", "one.jpg"),
      photo("p2", "two.jpg"),
      photo("p3", "three.jpg"),
    ];
    const user = userEvent.setup();
    renderFiles();
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.openPhoto("two.jpg") }),
    );

    const dialog = screen.getByRole("dialog", { name: "two.jpg" });
    expect(within(dialog).getByText("Tess Vaughn")).toBeTruthy();
    expect(
      within(dialog).getByText(MESSAGE_WORDS.photoPlace(2, 3)),
    ).toBeTruthy();
    const download = within(dialog).getByRole("link", {
      name: PHOTOS_COPY.download,
    });
    expect(download.getAttribute("href")).toBe(
      "https://signed.test/p2?token=abc",
    );
    expect(download.getAttribute("download")).toBe("two.jpg");
    expect(within(dialog).getByRole("img", { name: "two.jpg" })).toBeTruthy();
  });

  it("copies the photo shown, beside Download, and offers none on a video (#8634)", async () => {
    vi.stubGlobal("ClipboardItem", class {});
    const fetched = vi.fn(async () => new Response("", { status: 400 }));
    vi.stubGlobal("fetch", fetched);
    const user = userEvent.setup();
    // After `setup`, which puts its own clipboard in.
    vi.spyOn(navigator.clipboard, "write").mockResolvedValue(undefined);
    try {
      attachments.data = [
        photo("p1", "one.jpg"),
        photo("p2", "two.jpg"),
        { ...photo("v1", "clip.mp4"), content_type: "video/mp4" },
      ];
      renderFiles();
      await user.click(
        screen.getByRole("button", {
          name: MESSAGE_WORDS.openPhoto("two.jpg"),
        }),
      );
      await user.click(
        screen.getByRole("button", { name: PHOTOS_COPY.copyImage }),
      );
      expect(fetched).toHaveBeenCalledWith("https://signed.test/p2?token=abc");
      await user.keyboard("{ArrowRight}");
      expect(screen.getByRole("dialog", { name: "clip.mp4" })).toBeTruthy();
      expect(
        screen.getByRole("link", { name: PHOTOS_COPY.download }),
      ).toBeTruthy();
      expect(
        screen.queryByRole("button", { name: PHOTOS_COPY.copyImage }),
      ).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("steps with the arrows and the arrow keys, wrapping at the ends", async () => {
    attachments.data = [
      photo("p1", "one.jpg"),
      photo("p2", "two.jpg"),
      photo("p3", "three.jpg"),
    ];
    const user = userEvent.setup();
    renderFiles();
    await user.click(
      screen.getByRole("button", {
        name: MESSAGE_WORDS.openPhoto("three.jpg"),
      }),
    );

    await user.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.nextPhoto }),
    );
    expect(screen.getByRole("dialog", { name: "one.jpg" })).toBeTruthy();

    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("dialog", { name: "three.jpg" })).toBeTruthy();

    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("dialog", { name: "two.jpg" })).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: PHOTOS_COPY.download })
        .getAttribute("href"),
    ).toBe("https://signed.test/p2?token=abc");

    await user.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.showPhoto(1, 3) }),
    );
    expect(screen.getByRole("dialog", { name: "one.jpg" })).toBeTruthy();

    await user.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.previousPhoto }),
    );
    expect(screen.getByRole("dialog", { name: "three.jpg" })).toBeTruthy();

    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("dialog", { name: "one.jpg" })).toBeTruthy();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("dialog", { name: "two.jpg" })).toBeTruthy();
  });

  it("says when the photo was sent", async () => {
    attachments.data = [photo("p1", "one.jpg")];
    const user = userEvent.setup();
    renderFiles();
    await user.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.openPhoto("one.jpg") }),
    );
    const time = screen.getByRole("dialog").querySelector("time");
    expect(time?.getAttribute("dateTime")).toBe(message.created_at);
    expect(time?.textContent).toBe(formatDayTime(message.created_at));
  });

  it("gives the focus to the tile of the photo it was showing", async () => {
    attachments.data = [photo("p1", "one.jpg"), photo("p2", "two.jpg")];
    const user = userEvent.setup();
    renderFiles();
    await user.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.openPhoto("one.jpg") }),
    );
    await user.keyboard("{ArrowRight}");
    await user.keyboard("{Escape}");
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: MESSAGE_WORDS.openPhoto("two.jpg") }),
    );
  });

  it("closes when a refetch no longer lists the photo, and stays closed", async () => {
    attachments.data = [photo("p1", "one.jpg"), photo("p2", "two.jpg")];
    const user = userEvent.setup();
    const view = renderFiles();
    await user.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.openPhoto("two.jpg") }),
    );
    attachments.data = [photo("p1", "one.jpg")];
    view.rerender(
      <MessageAttachments message={message} confirmed sender={sender} />,
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    attachments.data = [photo("p1", "one.jpg"), photo("p2", "two.jpg")];
    view.rerender(
      <MessageAttachments message={message} confirmed sender={sender} />,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps a right-click and keys inside the viewer from reaching the row", async () => {
    attachments.data = [photo("p1", "one.jpg")];
    const onRowContextMenu = vi.fn();
    const onRowKeyDown = vi.fn();
    const user = userEvent.setup();
    render(
      <div onContextMenu={onRowContextMenu} onKeyDown={onRowKeyDown}>
        <MessageAttachments message={message} confirmed sender={sender} />
      </div>,
    );
    await user.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.openPhoto("one.jpg") }),
    );
    onRowKeyDown.mockClear();
    fireEvent.contextMenu(screen.getByRole("img", { name: "one.jpg" }));
    await user.keyboard("{ArrowRight}");
    expect(onRowContextMenu).not.toHaveBeenCalled();
    expect(onRowKeyDown).not.toHaveBeenCalled();
  });

  it("closes on Escape and on the close, and gives the focus back", async () => {
    attachments.data = [photo("p1", "one.jpg"), photo("p2", "two.jpg")];
    const user = userEvent.setup();
    renderFiles();
    const opener = screen.getByRole("button", {
      name: MESSAGE_WORDS.openPhoto("one.jpg"),
    });

    await user.click(opener);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);

    await user.click(opener);
    await user.click(screen.getByRole("button", { name: CONTROL_WORDS.close }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("draws no arrows, place or thumbnails for a lone photo", async () => {
    attachments.data = [photo("p1", "one.jpg")];
    const user = userEvent.setup();
    renderFiles();
    await user.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.openPhoto("one.jpg") }),
    );
    const dialog = screen.getByRole("dialog", { name: "one.jpg" });
    expect(
      within(dialog).queryByRole("button", { name: MESSAGE_WORDS.nextPhoto }),
    ).toBeNull();
    expect(
      within(dialog).queryByText(MESSAGE_WORDS.photoPlace(1, 1)),
    ).toBeNull();
    expect(
      within(dialog).getByRole("link", { name: PHOTOS_COPY.download }),
    ).toBeTruthy();
  });

  it('holds Reply and Go to message under the "...", each run once it closes', async () => {
    attachments.data = [photo("p1", "one.jpg")];
    const onReply = vi.fn();
    const onGoTo = vi.fn();
    const user = userEvent.setup();
    render(
      <MessageAttachments
        message={message}
        confirmed
        sender={sender}
        onReply={onReply}
        onGoTo={onGoTo}
      />,
    );
    const open = () =>
      user.click(
        screen.getByRole("button", {
          name: MESSAGE_WORDS.openPhoto("one.jpg"),
        }),
      );
    const frame = () =>
      act(() => new Promise((done) => requestAnimationFrame(done)));

    await open();
    await user.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.photoMore }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: MESSAGE_MENU_WORDS.reply }),
    );
    await frame();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onReply).toHaveBeenCalledTimes(1);

    await open();
    await user.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.photoMore }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: MESSAGE_WORDS.photoGoTo }),
    );
    await frame();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onGoTo).toHaveBeenCalledTimes(1);
  });

  it("keeps the photos through a failed background refetch", () => {
    attachments.data = [photo("p1", "one.jpg")];
    attachments.isError = true;
    renderFiles();
    expect(
      screen.getByRole("button", { name: MESSAGE_WORDS.openPhoto("one.jpg") }),
    ).toBeTruthy();
    attachments.isError = false;
  });

  it("leaves a file as a download row, not a photo", () => {
    attachments.data = [
      {
        ...photo("f1", "dues.xlsx"),
        content_type:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    ];
    renderFiles();
    expect(screen.getByRole("link", { name: /dues\.xlsx/ })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("opens a PDF over the window to read, with Download and Close", async () => {
    pdf.openPdf.mockClear();
    // A wide window, so Fit would fill it if nothing held the page's own size.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    const width = vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockReturnValue(1900);
    try {
      const user = userEvent.setup();
      attachments.data = [
        { ...photo("f1", "dues.pdf"), content_type: "application/pdf" },
      ];
      renderFiles();
      expect(screen.queryByRole("link")).toBeNull();
      const row = screen.getByRole("button", { name: /dues\.pdf/ });
      await user.click(row);

      const dialog = screen.getByRole("dialog", { name: "dues.pdf" });
      await within(dialog).findByText("Page 1 of 2");
      // The arrows and Page Down read on at once: the pages have the focus.
      const first = within(dialog).getAllByRole("img")[0]!;
      expect(document.activeElement).not.toBe(dialog);
      expect(document.activeElement!.contains(first)).toBe(true);
      // A letter page at its own size, 612 points across.
      expect(first.style.width).toBe("816px");
      expect(pdf.openPdf).toHaveBeenCalledWith(
        "https://signed.test/f1?token=abc",
        expect.anything(),
      );
      const download = within(dialog).getByRole("link", {
        name: PHOTOS_COPY.download,
      });
      expect(download.getAttribute("href")).toBe(
        "https://signed.test/f1?token=abc",
      );
      // It has the window already.
      expect(
        within(dialog).queryByRole("button", {
          name: RESOURCES_WORDS.fullWidth,
        }),
      ).toBeNull();

      // Control and + zooms the pages: the viewer stops its keys at its edge.
      fireEvent.keyDown(dialog, { key: "=", ctrlKey: true });
      expect(
        within(dialog).getByRole("button", { name: /Back to fit/ }),
      ).toBeTruthy();
      // A press on a page, or beside one, is part of reading it.
      await user.click(within(dialog).getAllByRole("img")[0]!);
      expect(screen.queryByRole("dialog")).toBeTruthy();

      await user.click(
        within(dialog).getByRole("button", { name: CONTROL_WORDS.close }),
      );
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(row);
    } finally {
      width.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("shows a large PDF before all of it is here, each page at its own size, and records it", async () => {
    vi.mocked(captureUiEvent).mockClear();
    // A receipt first, then a letter page: known only once the rest is here.
    const receipt = { width: 298, height: 420 };
    let bring!: (all: object) => void;
    const doc = { numPages: 2 };
    pdf.openPdf.mockResolvedValueOnce({
      doc,
      sizes: [receipt, receipt],
      rest: () => new Promise((done) => (bring = done)),
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const width = vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockReturnValue(1400);
    try {
      const user = userEvent.setup();
      const dues = {
        ...photo("f1", "dues.pdf"),
        content_type: "application/pdf",
      };
      attachments.data = [dues];
      renderFiles();
      await user.click(screen.getByRole("button", { name: /dues\.pdf/ }));
      const dialog = screen.getByRole("dialog", { name: "dues.pdf" });
      await within(dialog).findByText("Page 1 of 2");
      const pages = within(dialog).getAllByRole("img");
      const first = pages[0]!.style.width;
      await act(async () =>
        bring({ doc, sizes: [receipt, { width: 612, height: 792 }] }),
      );
      expect(pages[1]!.style.width).toBe("816px");
      expect(pages[0]!.style.width).toBe(first);

      expect(
        vi
          .mocked(captureUiEvent)
          .mock.calls.filter(([event]) => event === "file-opened"),
      ).toEqual([
        [
          "file-opened",
          expect.objectContaining({ outcome: "shown", from: "chat" }),
        ],
      ]);
      attachments.next = [{ ...dues, download_url: "https://signed.test/new" }];
      const { freshUrl } = pdf.openPdf.mock.lastCall![1] as {
        freshUrl: () => Promise<string | null>;
      };
      expect(await freshUrl()).toBe("https://signed.test/new");
    } finally {
      width.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("says a PDF didn't load, and tries again from a fresh link", async () => {
    pdf.openPdf.mockClear();
    pdf.openPdf.mockRejectedValueOnce(new FileDidntArrive());
    try {
      const user = userEvent.setup();
      const dues = {
        ...photo("f1", "dues.pdf"),
        content_type: "application/pdf",
      };
      attachments.data = [dues];
      renderFiles();
      await user.click(screen.getByRole("button", { name: /dues\.pdf/ }));
      const dialog = screen.getByRole("dialog", { name: "dues.pdf" });
      await within(dialog).findByText(RESOURCES_WORDS.cantShowFile);

      attachments.next = [
        { ...dues, download_url: "https://signed.test/f1?token=fresh" },
      ];
      await user.click(
        within(dialog).getByRole("button", { name: "Try again" }),
      );
      await within(dialog).findByText("Page 1 of 2");
      expect(pdf.openPdf.mock.calls.map(([url]) => url)).toEqual([
        "https://signed.test/f1?token=abc",
        "https://signed.test/f1?token=fresh",
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("draws a video as its first frame with Play and its length, and plays it in the viewer", async () => {
    const user = userEvent.setup();
    attachments.data = [
      photo("p1", "one.jpg"),
      {
        ...photo("v1", "clip.mov"),
        content_type: "video/quicktime",
        duration_seconds: 48,
      },
    ];
    renderFiles();
    const tile = screen.getByRole("button", {
      name: MESSAGE_WORDS.playVideo("clip.mov", "0:48"),
    });
    // Its tile is the poster, never the video itself.
    expect(tile.querySelector("img")?.getAttribute("src")).toBe(
      "https://signed.test/v1-preview",
    );
    await user.click(tile);
    const dialog = screen.getByRole("dialog");
    const player = within(dialog).getByLabelText("clip.mov");
    expect(player.tagName).toBe("VIDEO");
    expect((player as HTMLVideoElement).autoplay).toBe(true);
    expect(player.getAttribute("src")).toBe("https://signed.test/v1?token=abc");
  });

  it("leaves a video no browser plays (an imported AVI) as a file row", () => {
    attachments.data = [
      {
        ...photo("v1", "old.avi"),
        content_type: "video/x-msvideo",
      },
    ];
    renderFiles();
    expect(screen.getByRole("link", { name: /old\.avi/ })).toBeTruthy();
  });

  it("names the photo, video or file a press landed on, for Copy Image (#8634)", () => {
    attachments.data = [
      photo("p1", "one.jpg"),
      { ...photo("v1", "clip.mp4"), content_type: "video/mp4" },
      { ...photo("f1", "dues.pdf"), content_type: "application/pdf" },
    ];
    renderFiles();
    const tiles = screen.getAllByRole("button");
    expect(tiles.map((tile) => fileAt(tile))).toEqual(["p1", "v1", "f1"]);
    expect(fileAt(screen.getByText("dues.pdf"))).toBe("f1");
    expect(fileAt(document.body)).toBeNull();
  });
});
