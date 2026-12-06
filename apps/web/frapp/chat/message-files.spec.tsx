import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import type { MessageAttachment } from "@repo/hooks";
import { CONTROL_WORDS, MESSAGE_WORDS, PHOTOS_COPY } from "@repo/validation";
import { MessageFiles } from "./message-files";

/**
 * A message's photos open in the photo viewer (R15Messages, "A photo opened
 * large"), with Download beside the close (#6770): the arrows and the arrow
 * keys step and wrap, Escape closes, and Download is the signed URL.
 */
const attachments = vi.hoisted(() => ({
  data: [] as MessageAttachment[],
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMessageAttachments: () => ({
    isPending: false,
    isError: false,
    data: attachments.data,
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
  return render(<MessageFiles message={message} confirmed sender={sender} />);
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
});
