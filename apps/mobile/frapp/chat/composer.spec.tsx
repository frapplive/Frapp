import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StagedPhoto } from "@/lib/chat/use-chat-channel";

const state = vi.hoisted(() => ({
  gifsAvailable: true,
  pick: null as unknown,
  picks: [] as number[],
  uploads: [] as { channelId: string; uri: string }[],
  toasts: [] as string[],
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useRequestChatUploadUrl: () => ({ mutateAsync: vi.fn() }),
  useGifAvailability: () => ({
    available: state.gifsAvailable,
    provider: "KLIPY",
  }),
  gifToSend: (gif: { id: string }, provider: string) => ({
    id: gif.id,
    provider,
  }),
  useGifSearch: () => ({
    results: [],
    isLoading: false,
    isSearching: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }),
  useGifFavorites: () => ({
    favorites: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    isStarred: () => false,
  }),
  useToggleGifFavorite: () => ({ mutate: vi.fn() }),
}));
vi.mock("@/lib/chat/attachment-upload", () => ({
  CHAT_PHOTO_LIMIT: 3,
  pickChatPhotos: async (limit: number) => {
    state.picks.push(limit);
    return state.pick;
  },
  uploadChatPhoto: async (channelId: string, photo: { previewUri: string }) => {
    state.uploads.push({ channelId, uri: photo.previewUri });
    return { status: "cancelled" };
  },
}));
vi.mock("@/frapp/ui/toast", async () => ({
  ...(await vi.importActual<typeof import("@/frapp/ui/toast")>(
    "@/frapp/ui/toast",
  )),
  toast: (message: { line: string }) => state.toasts.push(message.line),
}));

import { COMPOSER_WORDS, GIF_PICKER_WORDS } from "@repo/validation";
import { FrappUi } from "@/frapp/ui/provider";
import { Composer } from "./composer";
import { type ComposerAttach, useComposerAttach } from "./composer-attach";
import { stagedPhotoName } from "./staged-photos";

function photo(
  key: string,
  status: StagedPhoto["status"] = "ready",
): StagedPhoto {
  return {
    key,
    previewUri: `file:///${key}.jpg`,
    width: 100,
    height: 100,
    status,
    attachment: null,
    reason: status === "failed" ? "It didn't upload." : null,
  };
}

function attachOf(over: Partial<ComposerAttach> = {}): ComposerAttach {
  return {
    photos: [],
    pickPhotos: vi.fn(),
    photoFull: null,
    removePhoto: vi.fn(),
    retryPhoto: vi.fn(),
    gif: { provider: "KLIPY", send: vi.fn() },
    ...over,
  };
}

/**
 * The phone composer's plus (#6995, step 4g): a small menu over the plus
 * with web's Photo and GIF, the photos waiting above the field, and the GIF
 * sheet. Words from the shared constants, as web's `composer-files.spec`.
 */
describe("the composer's plus on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.toasts = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (
    props: Partial<Parameters<typeof Composer>[0]> = {},
  ) => {
    const ui = (
      <FrappUi>
        <Composer
          placeholder="Message # Brothers"
          draft=""
          onDraft={vi.fn()}
          onSend={vi.fn()}
          canSend
          error={null}
          {...props}
        />
      </FrappUi>
    );
    await act(async () => {
      if (tree) tree.update(ui);
      else
        tree = create(ui, {
          // Where the plus sits on the screen, as `measureInWindow` reads it.
          createNodeMock: () => ({
            measureInWindow: (
              done: (x: number, y: number, w: number, h: number) => void,
            ) => done(16, 700, 32, 32),
          }),
        });
    });
  };
  const byLabel = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" && node.props.accessibilityLabel === label,
    );
  const press = async (label: string) => {
    const [node] = byLabel(label);
    expect(node, label).toBeDefined();
    await act(async () =>
      node!.props.onPress?.({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };
  const menuRows = () =>
    tree!.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "menuitem",
      )
      .map((node) => node.props.accessibilityLabel as string);
  const sendButton = () => byLabel(COMPOSER_WORDS.send)[0]!;

  it("draws no plus without anything to add", async () => {
    await draw();
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(0);
  });

  it("opens a small menu over the plus with web's Photo then GIF", async () => {
    await draw({ attach: attachOf() });
    await press(COMPOSER_WORDS.add);
    expect(menuRows()).toEqual([COMPOSER_WORDS.photo, COMPOSER_WORDS.gif]);
    const [menu] = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "menu",
    );
    expect(menu!.props.accessibilityLabel).toBe(COMPOSER_WORDS.add);
  });

  it("leaves GIF out where this server has no GIF search", async () => {
    await draw({ attach: attachOf({ gif: null }) });
    await press(COMPOSER_WORDS.add);
    expect(menuRows()).toEqual([COMPOSER_WORDS.photo]);
  });

  it("opens the library from Photo, and greys it with the limit once full", async () => {
    const attach = attachOf();
    await draw({ attach });
    await press(COMPOSER_WORDS.add);
    await press(COMPOSER_WORDS.photo);
    expect(attach.pickPhotos).toHaveBeenCalledTimes(1);

    const full = attachOf({ photoFull: "Up to 3 photos" });
    await draw({ attach: full });
    await press(COMPOSER_WORDS.add);
    expect(menuRows()).toContain(`${COMPOSER_WORDS.photo}. Up to 3 photos`);
    await press(`${COMPOSER_WORDS.photo}. Up to 3 photos`);
    expect(full.pickPhotos).not.toHaveBeenCalled();
  });

  it("opens the GIF sheet from GIF, and sends what is picked", async () => {
    await draw({ attach: attachOf() });
    expect(byLabel(GIF_PICKER_WORDS.label)).toHaveLength(0);
    await press(COMPOSER_WORDS.add);
    await press(COMPOSER_WORDS.gif);
    expect(byLabel(GIF_PICKER_WORDS.label)).not.toHaveLength(0);
    expect(byLabel(GIF_PICKER_WORDS.field("KLIPY"))).not.toHaveLength(0);
  });

  it("offers no plus while the send is held (a thread's reply offline)", async () => {
    await draw({ attach: attachOf(), hold: "You're offline." });
    expect(byLabel(COMPOSER_WORDS.add)).toHaveLength(0);
  });

  it("shows the photos waiting above the field, each with its own remove", async () => {
    const attach = attachOf({ photos: [photo("p1"), photo("p2")] });
    await draw({ attach });
    expect(byLabel(stagedPhotoName(0))).toHaveLength(1);
    await press(COMPOSER_WORDS.removeFile(stagedPhotoName(1)));
    expect(attach.removePhoto).toHaveBeenCalledWith("p2");
  });

  it("sends photos with no words, and waits while one is still going up", async () => {
    await draw({ attach: attachOf({ photos: [photo("p1")] }) });
    expect(sendButton().props.disabled).toBe(false);

    await draw({ attach: attachOf({ photos: [photo("p1", "uploading")] }) });
    expect(byLabel(COMPOSER_WORDS.uploading(stagedPhotoName(0)))).toHaveLength(
      1,
    );
    expect(sendButton().props.disabled).toBe(true);
    expect(sendButton().props.accessibilityHint).toBe(
      COMPOSER_WORDS.stillUploading,
    );
  });

  it("tries a photo that didn't upload again on a tap", async () => {
    const attach = attachOf({ photos: [photo("p1", "failed")] });
    await draw({ attach });
    const name = COMPOSER_WORDS.uploadFailed(stagedPhotoName(0));
    expect(byLabel(name)[0]!.props.accessibilityHint).toBe("It didn't upload.");
    await press(name);
    expect(attach.retryPhoto).toHaveBeenCalledWith("p1");
  });
});

describe("what the plus adds (useComposerAttach)", () => {
  type Chat = Parameters<typeof useComposerAttach>[0];
  let seen: ComposerAttach | null = null;
  let tree: ReactTestRenderer | undefined;
  function Probe({ chat }: { chat: Chat }) {
    seen = useComposerAttach(chat, "ch1");
    return null;
  }
  const chatOf = (over: Partial<Chat> = {}): Chat => ({
    photos: [],
    addPhotos: vi.fn(),
    removePhoto: vi.fn(),
    retryPhoto: vi.fn(),
    sendGif: vi.fn(async () => ({ ok: true as const })),
    ...over,
  });
  const mount = async (chat: Chat) => {
    await act(async () => {
      tree = create(<Probe chat={chat} />);
    });
    return seen!;
  };
  beforeEach(() => {
    state.gifsAvailable = true;
    state.pick = { status: "cancelled" };
    state.picks = [];
    state.uploads = [];
    state.toasts = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    seen = null;
  });

  it("stages the picked photos in this channel, each uploading to it", async () => {
    const chat = chatOf({ photos: [photo("p0")] });
    state.pick = {
      status: "picked",
      photos: [{ previewUri: "file:///a.jpg", width: 1, height: 2, asset: {} }],
    };
    const attach = await mount(chat);
    await act(async () => attach.pickPhotos());
    // Only as many as the message still holds.
    expect(state.picks).toEqual([2]);
    const staged = vi.mocked(chat.addPhotos).mock.calls[0]![0];
    expect(staged).toHaveLength(1);
    expect(staged[0]).toMatchObject({ previewUri: "file:///a.jpg" });
    await staged[0]!.upload();
    expect(state.uploads).toEqual([{ channelId: "ch1", uri: "file:///a.jpg" }]);
  });

  it("says why a pick was refused", async () => {
    state.pick = { status: "refused", reason: "Allow photo access." };
    const attach = await mount(chatOf());
    await act(async () => attach.pickPhotos());
    expect(state.toasts).toEqual(["Allow photo access."]);
  });

  it("names the limit in the shared words once the message is full", async () => {
    const attach = await mount(
      chatOf({ photos: [photo("a"), photo("b"), photo("c")] }),
    );
    expect(attach.photoFull).toBe("Up to 3 photos");
    await act(async () => attach.pickPhotos());
    expect(state.picks).toEqual([]);
  });

  it("offers GIFs only where the server has them, and says when one couldn't queue", async () => {
    state.gifsAvailable = false;
    expect((await mount(chatOf())).gif).toBeNull();
    act(() => tree?.unmount());

    state.gifsAvailable = true;
    const chat = chatOf({
      sendGif: vi.fn(async () => ({ ok: false as const, error: "No room." })),
    });
    const attach = await mount(chat);
    await act(async () => attach.gif!.send({ id: "g1" } as never));
    expect(chat.sendGif).toHaveBeenCalledWith({ id: "g1", provider: "KLIPY" });
    expect(state.toasts).toEqual(["No room."]);
  });
});
