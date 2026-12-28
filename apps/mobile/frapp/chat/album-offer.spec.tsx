import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoBurst } from "@repo/chat-core/photo-burst";

/**
 * The album offer under a burst of your own photos on the phone (#6892,
 * web's `album-offer.spec.tsx`): the line's words and its row actions,
 * and what the dialog draws.
 */
// The dialog's state and requests are the shared `useMakeAlbumForm`'s, with
// their own spec in `@repo/hooks`; here, what the dialog draws of them.
const form = vi.hoisted(() => ({
  current: null as null | Record<string, unknown>,
  asked: vi.fn(),
  submit: vi.fn(async () => undefined),
  setTitle: vi.fn(),
}));

const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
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
}));
vi.mock("@repo/hooks/use-photo-burst-offer", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/use-photo-burst-offer")
  >()),
  useMakeAlbumForm: (asked: unknown) => {
    form.asked(asked);
    return form.current;
  },
}));

import {
  ALBUM_AUDIENCE_LINES,
  ALBUM_OFFER_WORDS,
  CONTROL_WORDS,
  PHOTOS_COPY,
} from "@repo/validation";
import { AudienceLine } from "@/frapp/photos/audience-line";
import { FrappUi } from "@/frapp/ui/provider";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import {
  ALBUM_OFFER_ACTIONS,
  AlbumOfferLine,
  albumOfferActions,
  MakeAlbumDialog,
  type AlbumOfferKit,
} from "./album-offer";

const BURST: PhotoBurst = {
  key: "m1",
  messageIds: ["m1", "m2"],
  anchorId: "m2",
  photoCount: 4,
  lastAt: 0,
};

let tree: ReactTestRenderer | undefined;
const { press, find } = pressByLabel(() => tree!);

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

const field = () =>
  tree!.root.find(
    (node) =>
      (node.type as unknown) === "TextInput" &&
      typeof node.props.onChangeText === "function",
  );
const tiles = () =>
  tree!.root.find(
    (node) =>
      typeof node.type === "string" &&
      node.props.testID === "album-offer-tiles",
  );
const tileCount = () =>
  tiles().children.filter((child) => typeof child !== "string").length;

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
    for (const action of albumOfferActions(offer)) action.run();
    expect(offer.onMake).toHaveBeenCalledOnce();
    expect(offer.onKeep).toHaveBeenCalledOnce();
    expect(offer.onDismiss).toHaveBeenCalledOnce();
    // While the channel's album is being turned on, Keep leaves the row's
    // actions, as the drawn word greys, so a screen reader can't ask for it.
    const keeping = { ...offer, keeping: true };
    expect(albumOfferActions(keeping).map((action) => action.name)).toEqual([
      ALBUM_OFFER_ACTIONS.make.name,
      ALBUM_OFFER_ACTIONS.dismiss.name,
    ]);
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
      line: null,
      filesFailed: false,
      overLimit: false,
      title: "",
      setTitle: form.setTitle,
      made: false,
      pressWords: PHOTOS_COPY.createAlbum,
      unmet: ALBUM_OFFER_WORDS.needsTitle,
      pending: false,
      failure: null,
      submit: form.submit,
    };
  });
  const open = (onClose = vi.fn()) => {
    draw(
      <MakeAlbumDialog
        channelId="c1"
        channelName="officers"
        burst={BURST}
        onClose={onClose}
        onMade={vi.fn()}
      />,
    );
    return onClose;
  };

  it("stays shut without a burst", () => {
    draw(
      <MakeAlbumDialog
        channelId="c1"
        channelName="officers"
        burst={null}
        onClose={vi.fn()}
        onMade={vi.fn()}
      />,
    );
    expect(screenText(tree!)).not.toContain(PHOTOS_COPY.newAlbum);
  });

  it("draws the photos, named once by their count, and greys Create album until there is a title", async () => {
    open();
    expect(screenText(tree!)).toContain(PHOTOS_COPY.newAlbum);
    expect(tiles().props.accessibilityLabel).toBe("4 photos");
    expect(tileCount()).toBe(4);
    const [button] = find(PHOTOS_COPY.createAlbum);
    expect(button!.props.accessibilityState).toMatchObject({ disabled: true });
    expect(button!.props.accessibilityHint).toBe(ALBUM_OFFER_WORDS.needsTitle);
    await press(PHOTOS_COPY.createAlbum);
    expect(form.submit).not.toHaveBeenCalled();
  });

  it("types into the title and presses Create album", async () => {
    form.current = { ...form.current, title: "Rush", unmet: null };
    open();
    await act(async () => field().props.onChangeText("Rush!"));
    expect(form.setTitle).toHaveBeenCalledWith("Rush!");
    await press(PHOTOS_COPY.createAlbum);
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
    expect(field().props.editable).toBe(false);
    expect(find(ALBUM_OFFER_WORDS.tryAgain)).toHaveLength(1);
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
        drawn: 4,
        more: 49,
        total: 53,
      },
      overLimit: true,
    };
    open();
    expect(tileCount()).toBe(5);
    expect(screenText(tree!)).toContain("+49");
    expect(screenText(tree!)).toContain(ALBUM_OFFER_WORDS.firstOnly);
  });

  it("says who will see the album when it is made in a locked channel", () => {
    open();
    expect(form.asked).toHaveBeenLastCalledWith(
      expect.objectContaining({ channelId: "c1", channelName: "officers" }),
    );
    expect(tree!.root.findAllByType(AudienceLine)).toHaveLength(0);
    act(() => tree!.unmount());
    const line = ALBUM_AUDIENCE_LINES.album("officers");
    form.current = { ...form.current, line };
    open();
    expect(screenText(tree!)).toContain(line);
  });

  it("says when the photos can't be read, in their place", () => {
    form.current = { ...form.current, filesFailed: true };
    open();
    expect(screenText(tree!)).toContain(ALBUM_OFFER_WORDS.photosLoadFailed);
  });

  it("closes with Cancel", async () => {
    const onClose = open();
    await press(CONTROL_WORDS.cancel);
    expect(onClose).toHaveBeenCalled();
  });
});
