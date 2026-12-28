import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoBurst } from "@repo/chat-core/photo-burst";
import {
  ALBUM_AUDIENCE_LINES,
  ALBUM_OFFER_WORDS,
  CONTROL_WORDS,
  PHOTOS_COPY,
} from "@repo/validation";
import { AlbumOfferLine, MakeAlbumDialog } from "./album-offer";

/**
 * The album offer under a burst of your own photos (#6462): the line's
 * buttons, and what the dialog draws. Its state and requests are the shared
 * `useMakeAlbumForm`'s, with their own spec in `@repo/hooks`.
 */
const form = vi.hoisted(() => ({
  current: null as null | Record<string, unknown>,
  submit: vi.fn(async () => undefined),
  setTitle: vi.fn(),
}));
const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("@repo/hooks/use-photo-burst-offer", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/use-photo-burst-offer")
  >()),
  useMakeAlbumForm: () => form.current,
}));

const BURST: PhotoBurst = {
  key: "m1",
  messageIds: ["m1", "m2"],
  anchorId: "m2",
  photoCount: 4,
  lastAt: 0,
};

afterEach(cleanup);

const button = (name: string) => screen.getByRole("button", { name });

function open(onMade = vi.fn(), onClose = vi.fn()) {
  render(
    <MakeAlbumDialog
      channelId="c1"
      channelName="general"
      burst={BURST}
      onClose={onClose}
      onMade={onMade}
    />,
  );
  return { onMade, onClose };
}

describe("the offer's line", () => {
  it("offers the album, and the channel's own only to someone who may keep it", async () => {
    const offer = {
      onMake: vi.fn(),
      onKeep: vi.fn(),
      keeping: false,
      onDismiss: vi.fn(),
    };
    const view = render(<AlbumOfferLine offer={offer} own={false} />);
    await userEvent.click(button(ALBUM_OFFER_WORDS.make));
    await userEvent.click(button(ALBUM_OFFER_WORDS.keep));
    await userEvent.click(button(ALBUM_OFFER_WORDS.dismiss));
    expect(offer.onMake).toHaveBeenCalledOnce();
    expect(offer.onKeep).toHaveBeenCalledOnce();
    expect(offer.onDismiss).toHaveBeenCalledOnce();

    view.rerender(
      <AlbumOfferLine offer={{ ...offer, onKeep: null }} own={false} />,
    );
    expect(
      screen.queryByRole("button", { name: ALBUM_OFFER_WORDS.keep }),
    ).toBeNull();
    expect(button(ALBUM_OFFER_WORDS.make)).toBeInTheDocument();
  });
});

describe("Make an album from these", () => {
  const photo = (id: string) => ({
    id,
    message_id: "m1",
    filename: `${id}.jpg`,
    content_type: "image/jpeg",
    byte_size: 1,
    width: 4,
    height: 3,
    download_url: `https://files.test/${id}`,
  });
  beforeEach(() => {
    form.submit.mockClear();
    form.setTitle.mockClear();
    form.current = {
      tiles: {
        photos: [photo("p1"), photo("p2"), photo("p3"), photo("p4")],
        drawn: 4,
        more: 0,
        total: 4,
      },
      filesFailed: false,
      overLimit: false,
      title: "",
      setTitle: form.setTitle,
      line: null,
      made: false,
      pressWords: PHOTOS_COPY.createAlbum,
      unmet: ALBUM_OFFER_WORDS.needsTitle,
      pending: false,
      problem: null,
      submit: form.submit,
    };
  });

  it("stays shut without a burst", () => {
    render(
      <MakeAlbumDialog
        channelId="c1"
        channelName="general"
        burst={null}
        onClose={vi.fn()}
        onMade={vi.fn()}
      />,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("draws the photos, named once by their count, and greys Create album until there is a title", async () => {
    open();
    expect(
      screen.getByRole("dialog", { name: PHOTOS_COPY.newAlbum }),
    ).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "4 photos" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(button(PHOTOS_COPY.createAlbum)).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await userEvent.click(button(PHOTOS_COPY.createAlbum));
    expect(form.submit).not.toHaveBeenCalled();
  });

  it("says who will see an album made in a locked channel, and nothing in an open one", () => {
    const line = ALBUM_AUDIENCE_LINES.album("exec");
    open();
    expect(screen.queryByText(line)).toBeNull();
    cleanup();
    form.current = { ...form.current, line };
    open();
    expect(screen.getByText(line).closest("p")).toHaveAttribute(
      "role",
      "status",
    );
  });

  it("types into the title and submits", async () => {
    form.current = { ...form.current, unmet: null };
    open();
    await userEvent.type(screen.getByLabelText(PHOTOS_COPY.albumTitle), "R");
    expect(form.setTitle).toHaveBeenCalledWith("R");
    await userEvent.click(button(PHOTOS_COPY.createAlbum));
    expect(form.submit).toHaveBeenCalledOnce();
  });

  it("once made, fixes the title, offers Try again and says what went wrong", () => {
    form.current = {
      ...form.current,
      title: "Rush",
      made: true,
      unmet: null,
      pressWords: ALBUM_OFFER_WORDS.tryAgain,
      failure: { line: ALBUM_OFFER_WORDS.addFailed, retry: true },
    };
    open();
    expect(screen.getByLabelText(PHOTOS_COPY.albumTitle)).toBeDisabled();
    expect(button(ALBUM_OFFER_WORDS.tryAgain)).toBeInTheDocument();
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: ALBUM_OFFER_WORDS.addFailed,
      }),
    );
  });

  it("counts the rest on the last square, and says only the first go in", () => {
    form.current = {
      ...form.current,
      tiles: {
        ...(form.current!.tiles as object),
        drawn: 9,
        more: 44,
        total: 53,
      },
      overLimit: true,
    };
    open();
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    expect(screen.getByText("+44")).toBeInTheDocument();
    expect(screen.getByText(ALBUM_OFFER_WORDS.firstOnly)).toBeInTheDocument();
  });

  it("says when the photos can't be read, in their place", () => {
    form.current = { ...form.current, filesFailed: true };
    open();
    expect(
      screen.getByText(ALBUM_OFFER_WORDS.photosLoadFailed, { selector: "p" }),
    ).toBeInTheDocument();
  });

  it("closes with Cancel", async () => {
    const { onClose } = open();
    await userEvent.click(button(CONTROL_WORDS.cancel));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
