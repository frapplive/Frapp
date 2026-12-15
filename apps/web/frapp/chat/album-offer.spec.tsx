import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoBurst } from "@repo/chat-core/photo-burst";
import {
  ALBUM_ADD_MAX,
  ALBUM_OFFER_WORDS,
  CONTROL_WORDS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
} from "@repo/validation";
import { AlbumOfferLine, MakeAlbumDialog } from "./album-offer";

/**
 * The album offer under a burst of your own photos (#6462): the line's
 * buttons, and the dialog's two requests.
 */
const api = vi.hoisted(() => ({
  files: { data: undefined, isError: false } as {
    data: unknown[] | undefined;
    isError: boolean;
  },
  asked: [] as unknown[],
  create: vi.fn(),
  add: vi.fn(),
}));

vi.mock("@repo/hooks", () => ({
  useMessagesAttachments: (...args: unknown[]) => {
    api.asked = args;
    return api.files;
  },
}));
// The dialog's two requests, made by the shared `useMakeAlbumFromBurst`.
vi.mock("@repo/hooks/use-photo-albums", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-photo-albums")>()),
  useCreatePhotoAlbum: () => ({ mutateAsync: api.create, isPending: false }),
  useAddAlbumPhotos: () => ({ mutateAsync: api.add, isPending: false }),
}));

const BURST: PhotoBurst = {
  key: "m1",
  messageIds: ["m1", "m2"],
  anchorId: "m2",
  photoCount: 4,
  lastAt: 0,
};

const photo = (id: string, content_type = "image/jpeg") => ({
  id,
  message_id: "m1",
  filename: `${id}.jpg`,
  content_type,
  byte_size: 1,
  width: 4,
  height: 3,
  download_url: `https://files.test/${id}`,
});

beforeEach(() => {
  api.files = {
    data: [
      photo("p1"),
      photo("p2"),
      photo("notes", "application/pdf"),
      photo("p3"),
      photo("p4"),
    ],
    isError: false,
  };
  api.create = vi.fn(async (title: string) => ({ id: "album-1", title }));
  api.add = vi.fn(async () => ({ id: "album-1" }));
});
afterEach(cleanup);

const button = (name: string) => screen.getByRole("button", { name });

function open(onMade = vi.fn(), onClose = vi.fn()) {
  render(
    <MakeAlbumDialog
      channelId="c1"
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
    const view = render(<AlbumOfferLine offer={offer} />);
    await userEvent.click(button(ALBUM_OFFER_WORDS.make));
    await userEvent.click(button(ALBUM_OFFER_WORDS.keep));
    await userEvent.click(button(ALBUM_OFFER_WORDS.dismiss));
    expect(offer.onMake).toHaveBeenCalledOnce();
    expect(offer.onKeep).toHaveBeenCalledOnce();
    expect(offer.onDismiss).toHaveBeenCalledOnce();

    view.rerender(<AlbumOfferLine offer={{ ...offer, onKeep: null }} />);
    expect(
      screen.queryByRole("button", { name: ALBUM_OFFER_WORDS.keep }),
    ).toBeNull();
    expect(button(ALBUM_OFFER_WORDS.make)).toBeInTheDocument();
  });
});

describe("Make an album from these", () => {
  it("stays shut without a burst", () => {
    render(
      <MakeAlbumDialog
        channelId="c1"
        burst={null}
        onClose={vi.fn()}
        onMade={vi.fn()}
      />,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("reads the burst's own messages, and shows its photos and not its files", () => {
    open();
    expect(api.asked).toEqual(["c1", ["m1", "m2"], true]);
    expect(
      screen.getByRole("dialog", { name: PHOTOS_COPY.newAlbum }),
    ).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "4 photos" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });

  it("makes nothing until it has a title", async () => {
    open();
    await userEvent.click(button(PHOTOS_COPY.createAlbum));
    expect(api.create).not.toHaveBeenCalled();
    expect(button(PHOTOS_COPY.createAlbum)).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("makes the album, then adds the photos by their attachment ids", async () => {
    const { onMade } = open();
    await userEvent.type(
      screen.getByLabelText(PHOTOS_COPY.albumTitle),
      " Spring formal ",
    );
    await userEvent.click(button(PHOTOS_COPY.createAlbum));
    await waitFor(() =>
      expect(onMade).toHaveBeenCalledWith({
        id: "album-1",
        title: "Spring formal",
      }),
    );
    expect(api.create).toHaveBeenCalledWith("Spring formal");
    expect(api.add).toHaveBeenCalledWith({
      albumId: "album-1",
      chat_attachment_ids: ["p1", "p2", "p3", "p4"],
    });
  });

  it("says so when the album can't be made, and makes no second one on the next press", async () => {
    api.create = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockImplementation(async (title: string) => ({ id: "album-1", title }));
    const { onMade } = open();
    await userEvent.type(screen.getByLabelText(PHOTOS_COPY.albumTitle), "Rush");
    await userEvent.click(button(PHOTOS_COPY.createAlbum));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      PHOTOS_WRITE_FAILED.create,
    );
    expect(api.add).not.toHaveBeenCalled();
    await userEvent.click(button(PHOTOS_COPY.createAlbum));
    await waitFor(() => expect(onMade).toHaveBeenCalled());
    expect(api.create).toHaveBeenCalledTimes(2);
  });

  it("tries a failed add again into the same album", async () => {
    api.add = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue({ id: "album-1" });
    const { onMade } = open();
    await userEvent.type(screen.getByLabelText(PHOTOS_COPY.albumTitle), "Rush");
    await userEvent.click(button(PHOTOS_COPY.createAlbum));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      ALBUM_OFFER_WORDS.addFailed,
    );
    expect(onMade).not.toHaveBeenCalled();
    await userEvent.click(button(ALBUM_OFFER_WORDS.tryAgain));
    await waitFor(() => expect(onMade).toHaveBeenCalled());
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.add).toHaveBeenCalledTimes(2);
    expect(api.add).toHaveBeenLastCalledWith(
      expect.objectContaining({ albumId: "album-1" }),
    );
  });

  it("adds to the album already made when the dialog was closed after a failed add", async () => {
    api.add = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue({ id: "album-1" });
    open();
    await userEvent.type(screen.getByLabelText(PHOTOS_COPY.albumTitle), "Rush");
    await userEvent.click(button(PHOTOS_COPY.createAlbum));
    await screen.findByRole("alert");
    cleanup();
    // Opened again from the offer, which is still under the burst.
    const { onMade } = open();
    expect(screen.getByLabelText(PHOTOS_COPY.albumTitle)).toHaveValue("Rush");
    await userEvent.click(button(ALBUM_OFFER_WORDS.tryAgain));
    await waitFor(() =>
      expect(onMade).toHaveBeenCalledWith({ id: "album-1", title: "Rush" }),
    );
    expect(api.create).toHaveBeenCalledOnce();
  });

  it("sends the first photos of a burst over one add's limit, and says so", async () => {
    api.files = {
      data: Array.from({ length: ALBUM_ADD_MAX + 3 }, (_, index) =>
        photo(`p${index}`),
      ),
      isError: false,
    };
    open();
    expect(screen.getByText(ALBUM_OFFER_WORDS.firstOnly)).toBeInTheDocument();
    // Ten tiles at most: nine photos, and the rest counted on the last.
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    expect(screen.getByText(`+${ALBUM_ADD_MAX + 3 - 9}`)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(PHOTOS_COPY.albumTitle), "Rush");
    await userEvent.click(button(PHOTOS_COPY.createAlbum));
    await waitFor(() => expect(api.add).toHaveBeenCalled());
    expect(api.add.mock.calls[0]?.[0].chat_attachment_ids).toHaveLength(
      ALBUM_ADD_MAX,
    );
  });

  it("holds the shape while the photos are read, and makes nothing when they can't be", async () => {
    api.files = { data: undefined, isError: false };
    const view = render(
      <MakeAlbumDialog
        channelId="c1"
        burst={BURST}
        onClose={vi.fn()}
        onMade={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(BURST.photoCount);
    api.files = { data: undefined, isError: true };
    view.rerender(
      <MakeAlbumDialog
        channelId="c1"
        burst={BURST}
        onClose={vi.fn()}
        onMade={vi.fn()}
      />,
    );
    expect(
      // The line; the greyed button holds the same words as its reason.
      screen.getByText(ALBUM_OFFER_WORDS.photosLoadFailed, { selector: "p" }),
    ).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(PHOTOS_COPY.albumTitle), "Rush");
    await userEvent.click(button(PHOTOS_COPY.createAlbum));
    expect(api.create).not.toHaveBeenCalled();
  });

  it("closes with Cancel", async () => {
    const { onClose } = open();
    await userEvent.click(button(CONTROL_WORDS.cancel));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
