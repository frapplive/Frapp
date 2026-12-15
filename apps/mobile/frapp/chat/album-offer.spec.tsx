import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoBurst } from "@repo/chat-core/photo-burst";

/**
 * The album offer under a burst of your own photos on the phone (#6892,
 * web's `album-offer.spec.tsx`): the line's buttons and its row actions,
 * and the dialog's two requests.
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

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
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

import {
  ALBUM_ADD_MAX,
  ALBUM_OFFER_WORDS,
  CONTROL_WORDS,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
} from "@repo/validation";
import { FrappUi } from "@/frapp/ui/provider";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import {
  ALBUM_OFFER_ACTIONS,
  AlbumOfferLine,
  albumOfferActions,
  MakeAlbumDialog,
  runAlbumOfferAction,
  type AlbumOfferKit,
} from "./album-offer";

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

let tree: ReactTestRenderer | undefined;
const { press, find } = pressByLabel(() => tree!);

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
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

function draw(node: React.ReactNode) {
  act(() => {
    tree = create(<FrappUi>{node}</FrappUi>);
  });
  return tree!;
}

function open(onMade = vi.fn(), onClose = vi.fn()) {
  draw(
    <MakeAlbumDialog
      channelId="c1"
      burst={BURST}
      onClose={onClose}
      onMade={onMade}
    />,
  );
  return { onMade, onClose };
}

const field = () =>
  tree!.root.find(
    (node) =>
      (node.type as unknown) === "TextInput" &&
      typeof node.props.onChangeText === "function",
  );
const type = async (words: string) =>
  act(async () => field().props.onChangeText(words));
const tiles = () =>
  tree!.root.find(
    (node) =>
      typeof node.type === "string" &&
      node.props.testID === "album-offer-tiles",
  );
const tileCount = () =>
  tiles().children.filter((child) => typeof child !== "string").length;
const settle = () => act(async () => undefined);

describe("the offer's line", () => {
  const kit = (): AlbumOfferKit => ({
    onMake: vi.fn(),
    onKeep: vi.fn(),
    keeping: false,
    onDismiss: vi.fn(),
  });

  it("offers the album, and the channel's own only to someone who may keep it, in web's order", async () => {
    const offer = kit();
    draw(<AlbumOfferLine offer={offer} />);
    expect(
      find(/./)
        .map((node) => node.props.accessibilityLabel)
        .filter((label) =>
          [
            ALBUM_OFFER_WORDS.make,
            ALBUM_OFFER_WORDS.keep,
            ALBUM_OFFER_WORDS.dismiss,
          ].includes(label),
        ),
    ).toEqual([
      ALBUM_OFFER_WORDS.make,
      ALBUM_OFFER_WORDS.keep,
      ALBUM_OFFER_WORDS.dismiss,
    ]);
    await press(ALBUM_OFFER_WORDS.make);
    await press(ALBUM_OFFER_WORDS.keep);
    await press(ALBUM_OFFER_WORDS.dismiss);
    expect(offer.onMake).toHaveBeenCalledOnce();
    expect(offer.onKeep).toHaveBeenCalledOnce();
    expect(offer.onDismiss).toHaveBeenCalledOnce();

    act(() => tree!.unmount());
    draw(<AlbumOfferLine offer={{ ...offer, onKeep: null }} />);
    expect(find(ALBUM_OFFER_WORDS.keep)).toHaveLength(0);
    expect(find(ALBUM_OFFER_WORDS.make)).toHaveLength(1);
  });

  it("greys Keep while the channel's album is being turned on, and ignores a press", async () => {
    const offer = { ...kit(), keeping: true };
    draw(<AlbumOfferLine offer={offer} />);
    const [keep] = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === ALBUM_OFFER_WORDS.keep,
    );
    expect(keep!.props.accessibilityState).toMatchObject({
      disabled: true,
      busy: true,
    });
    expect(keep!.props.onPress).toBeUndefined();
    expect(offer.onKeep).not.toHaveBeenCalled();
  });

  it("gives the row the same actions for a screen reader", () => {
    const offer = kit();
    expect(albumOfferActions(offer).map((action) => action.name)).toEqual([
      ALBUM_OFFER_ACTIONS.make.name,
      ALBUM_OFFER_ACTIONS.keep.name,
      ALBUM_OFFER_ACTIONS.dismiss.name,
    ]);
    expect(
      albumOfferActions({ ...offer, onKeep: null }).map(
        (action) => action.name,
      ),
    ).toEqual([
      ALBUM_OFFER_ACTIONS.make.name,
      ALBUM_OFFER_ACTIONS.dismiss.name,
    ]);
    expect(runAlbumOfferAction(offer, ALBUM_OFFER_ACTIONS.make.name)).toBe(
      true,
    );
    expect(runAlbumOfferAction(offer, ALBUM_OFFER_ACTIONS.keep.name)).toBe(
      true,
    );
    expect(runAlbumOfferAction(offer, ALBUM_OFFER_ACTIONS.dismiss.name)).toBe(
      true,
    );
    expect(runAlbumOfferAction(offer, "something-else")).toBe(false);
    expect(offer.onMake).toHaveBeenCalledOnce();
    expect(offer.onKeep).toHaveBeenCalledOnce();
    expect(offer.onDismiss).toHaveBeenCalledOnce();
    // While the channel's album is being turned on, Keep leaves the row's
    // actions, as the drawn word greys, and a stale one does nothing.
    const keeping = { ...offer, keeping: true };
    expect(albumOfferActions(keeping).map((action) => action.name)).toEqual([
      ALBUM_OFFER_ACTIONS.make.name,
      ALBUM_OFFER_ACTIONS.dismiss.name,
    ]);
    runAlbumOfferAction(keeping, ALBUM_OFFER_ACTIONS.keep.name);
    expect(offer.onKeep).toHaveBeenCalledOnce();
  });
});

describe("Make an album from these", () => {
  it("stays shut without a burst", () => {
    draw(
      <MakeAlbumDialog
        channelId="c1"
        burst={null}
        onClose={vi.fn()}
        onMade={vi.fn()}
      />,
    );
    expect(screenText(tree!)).not.toContain(PHOTOS_COPY.newAlbum);
  });

  it("reads the burst's own messages, and shows its photos and not its files", () => {
    open();
    expect(api.asked).toEqual(["c1", ["m1", "m2"], true]);
    expect(screenText(tree!)).toContain(PHOTOS_COPY.newAlbum);
    expect(tiles().props.accessibilityLabel).toBe("4 photos");
    expect(tileCount()).toBe(4);
  });

  it("makes nothing until it has a title", async () => {
    open();
    await press(PHOTOS_COPY.createAlbum);
    expect(api.create).not.toHaveBeenCalled();
    const [button] = find(PHOTOS_COPY.createAlbum);
    expect(button!.props.accessibilityState).toMatchObject({ disabled: true });
    expect(button!.props.accessibilityHint).toBe(ALBUM_OFFER_WORDS.needsTitle);
  });

  it("makes the album, then adds the photos by their attachment ids", async () => {
    const { onMade } = open();
    await type(" Spring formal ");
    await press(PHOTOS_COPY.createAlbum);
    await settle();
    expect(api.create).toHaveBeenCalledWith("Spring formal");
    expect(api.add).toHaveBeenCalledWith({
      albumId: "album-1",
      chat_attachment_ids: ["p1", "p2", "p3", "p4"],
    });
    expect(onMade).toHaveBeenCalledWith({
      id: "album-1",
      title: "Spring formal",
    });
  });

  it("says so when the album can't be made, and makes no second one on the next press", async () => {
    api.create = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockImplementation(async (title: string) => ({ id: "album-1", title }));
    const { onMade } = open();
    await type("Rush");
    await press(PHOTOS_COPY.createAlbum);
    await settle();
    expect(screenText(tree!)).toContain(PHOTOS_WRITE_FAILED.create);
    expect(api.add).not.toHaveBeenCalled();
    await press(PHOTOS_COPY.createAlbum);
    await settle();
    expect(onMade).toHaveBeenCalled();
    expect(api.create).toHaveBeenCalledTimes(2);
  });

  it("tries a failed add again into the same album", async () => {
    api.add = vi
      .fn()
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue({ id: "album-1" });
    const { onMade } = open();
    await type("Rush");
    await press(PHOTOS_COPY.createAlbum);
    await settle();
    expect(screenText(tree!)).toContain(ALBUM_OFFER_WORDS.addFailed);
    expect(onMade).not.toHaveBeenCalled();
    // Made: the title is the album's now, and the press only adds.
    expect(field().props.editable).toBe(false);
    await press(ALBUM_OFFER_WORDS.tryAgain);
    await settle();
    expect(onMade).toHaveBeenCalled();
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
    await type("Rush");
    await press(PHOTOS_COPY.createAlbum);
    await settle();
    expect(screenText(tree!)).toContain(ALBUM_OFFER_WORDS.addFailed);
    act(() => tree!.unmount());
    // Opened again from the offer, which is still under the burst.
    const { onMade } = open();
    expect(field().props.value).toBe("Rush");
    await press(ALBUM_OFFER_WORDS.tryAgain);
    await settle();
    expect(onMade).toHaveBeenCalledWith({ id: "album-1", title: "Rush" });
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
    expect(screenText(tree!)).toContain(ALBUM_OFFER_WORDS.firstOnly);
    // One row of five at most: four photos, and the rest counted on the
    // last, so the dialog stays short enough to sit above the keyboard.
    expect(tileCount()).toBe(5);
    expect(screenText(tree!)).toContain(`+${ALBUM_ADD_MAX + 3 - 4}`);
    await type("Rush");
    await press(PHOTOS_COPY.createAlbum);
    await settle();
    expect(api.add.mock.calls[0]?.[0].chat_attachment_ids).toHaveLength(
      ALBUM_ADD_MAX,
    );
  });

  it("holds the shape while the photos are read, and makes nothing when they can't be", async () => {
    api.files = { data: undefined, isError: false };
    open();
    expect(tileCount()).toBe(BURST.photoCount);
    expect(tiles().props.accessibilityState).toMatchObject({ busy: true });
    act(() => tree!.unmount());
    api.files = { data: undefined, isError: true };
    open();
    expect(screenText(tree!)).toContain(ALBUM_OFFER_WORDS.photosLoadFailed);
    await type("Rush");
    await press(PHOTOS_COPY.createAlbum);
    expect(api.create).not.toHaveBeenCalled();
  });

  it("closes with Cancel", async () => {
    const { onClose } = open();
    await press(CONTROL_WORDS.cancel);
    expect(onClose).toHaveBeenCalled();
  });
});
