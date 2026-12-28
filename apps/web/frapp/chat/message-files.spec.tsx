import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatDayTime } from "@repo/formatting";
import type { MessageAttachment } from "@repo/hooks";
import {
  CONTROL_WORDS,
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
  PHOTOS_COPY,
} from "@repo/validation";
import { MessageAttachments } from "./message-files";
import { fileAt } from "./photo-viewer";

/**
 * A message's photos open in the photo viewer (R15Messages, "A photo opened
 * large"), with Download beside the close (#6770) and Reply and Go to
 * message under its "..." (#8280): the arrows and the arrow keys step and
 * wrap, Escape closes, and Download is the signed URL.
 */
const attachments = vi.hoisted(() => ({
  data: [] as MessageAttachment[],
  isError: false,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMessageAttachments: () => ({
    isPending: false,
    isError: attachments.isError,
    data: attachments.data,
    refetch: async () => ({ data: attachments.data }),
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
        ...photo("f1", "dues.pdf"),
        content_type: "application/pdf",
      },
    ];
    renderFiles();
    expect(screen.getByRole("link", { name: /dues\.pdf/ })).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: MESSAGE_WORDS.openPhoto("dues.pdf"),
      }),
    ).toBeNull();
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
    expect(tiles.map((tile) => fileAt(tile))).toEqual(["p1", "v1"]);
    expect(fileAt(screen.getByText("dues.pdf"))).toBe("f1");
    expect(fileAt(document.body)).toBeNull();
  });
});
