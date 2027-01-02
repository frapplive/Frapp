import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as WebBrowser from "expo-web-browser";
import type { ChatMessage } from "@repo/chat-core/types";
import type { MessageAttachment } from "@repo/hooks";

const state = vi.hoisted(() => ({
  calls: [] as { channelId: string; messageId: string; enabled: boolean }[],
  result: { isPending: true, data: undefined } as {
    isPending: boolean;
    data: readonly MessageAttachment[] | undefined;
  },
  autoplay: true,
  toasts: [] as string[],
  canSave: true,
  saved: [] as unknown[],
  copied: [] as unknown[],
  saveOutcome: { kind: "saved", saved: 1 } as { kind: string; saved?: number },
  drawsPdf: true,
  offline: false,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("./open-link", () => ({
  openBodyLink: vi.fn(),
  openLinkedPath: vi.fn(),
}));
vi.mock("../resources/pdf-file", () => ({ canDrawPdf: () => state.drawsPdf }));
vi.mock("@/lib/save-photos", () => ({
  CAMERA_ROLL_NAME: "Photos",
  canSavePhotos: () => state.canSave,
  savePhotos: async (photos: unknown[]) => {
    state.saved.push(...photos);
    return state.saveOutcome;
  },
}));
vi.mock("@/frapp/ui/copy-image", async () => {
  const { PHOTOS_COPY: words } = await import("@repo/validation");
  return {
    useCopyImage: (photo: unknown) =>
      photo && {
        symbol: "copy",
        label: words.copyImage,
        onPress: () => state.copied.push(photo),
      },
  };
});
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    (message: { line: string }) => state.toasts.push(message.line),
  ),
}));
vi.mock("@repo/hooks", async () => {
  const tasks = await vi.importActual<
    typeof import("@repo/hooks/task-mentions")
  >("@repo/hooks/task-mentions");
  const records = await vi.importActual<
    typeof import("@repo/hooks/record-mentions")
  >("@repo/hooks/record-mentions");
  return {
    recordMentionShown: records.recordMentionShown,
    useRecordMention: () => ({ data: undefined }),
    taskMentionShown: tasks.taskMentionShown,
    useChapterAccent: () => null,
    useNowDate: () => new Date("2026-12-05T12:00:00Z"),
    useTaskMention: () => ({ data: undefined }),
    useAutoplayGifs: () => state.autoplay,
    // Read only when a video's link has expired (`photo-viewer.spec.tsx`).
    useFreshMessageAttachments: () => ({ mutateAsync: vi.fn() }),
    useMessageAttachments: (
      channelId: string,
      messageId: string,
      enabled: boolean,
    ) => {
      state.calls.push({ channelId, messageId, enabled });
      return enabled ? state.result : { isPending: true, data: undefined };
    },
  };
});

import type { BlockState } from "@repo/chat-core/blocks";
import { MentionChipTargetsContext } from "@repo/hooks/mention-chips";
import { COMPOSER_WORDS, MESSAGE_WORDS, PHOTOS_COPY } from "@repo/validation";
import {
  dropAllStagedPhotos,
  type NewStagedPhoto,
  stagedPhotosEra,
  stagePhotos,
} from "@/lib/chat/staged-photos";
import { opacity, size } from "@repo/theme/phone";
import { pickedPhoto } from "@/test/picked-photo";
import { screenText } from "@/test/screen-text";
import { MessageRow, type RowKit } from "./message-row";
import { uploadName } from "./composer-uploads";
import { openLinkedPath } from "./open-link";
import { ProgressRing } from "@repo/ui/phone/progress";
import { OnBackground } from "@repo/ui/phone/message-words";
import { bubblesOf } from "@/test/bubbles";
import { flatStyle } from "@/test/flat-style";

const THUMBHASH = "1QcSHQRnh493V4dIh4eXh1h4kJUI";
const READY_NO_BLOCKS: BlockState = {
  status: "ready",
  ids: new Set(),
  unblocked: new Set(),
  cleared: new Set(),
};

function message(extra: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    client_message_id: "c1",
    channel_id: "ch1",
    sender_id: "u1",
    content: "",
    created_at: "2026-12-04T18:00:00Z",
    updated_at: "2026-12-04T18:00:00Z",
    edited_at: null,
    is_deleted: false,
    reactions: {},
    mentions: [],
    attachment_count: 0,
    _status: "confirmed",
    ...extra,
  } as unknown as ChatMessage;
}

function file(
  id: string,
  filename: string,
  extra: Partial<MessageAttachment> = {},
): MessageAttachment {
  return {
    id,
    message_id: "m1",
    filename,
    content_type: "image/jpeg",
    byte_size: 2048,
    width: 1600,
    height: 1200,
    thumbhash: THUMBHASH,
    download_url: `https://files.example/${id}`,
    preview_url: `https://files.example/${id}-preview`,
    ...extra,
  } as MessageAttachment;
}

/** What a PDF's attachment has in place of a photo's. */
const PDF: Partial<MessageAttachment> = {
  content_type: "application/pdf",
  width: null,
  height: null,
  thumbhash: null,
  preview_url: null,
};

function kit(over: Partial<RowKit> = {}): RowKit {
  return {
    viewerId: "u2",
    density: "cozy",
    authorOf: () => ({
      name: "Jordan Ellis",
      src: null,
      tint: null,
      roleColor: null,
      flair: false,
    }),
    flair: { on: false, candles: null },
    canReact: true,
    blockState: READY_NO_BLOCKS,
    toggleReaction: vi.fn(),
    retry: vi.fn(),
    discard: vi.fn(),
    nameOf: (id) => `Person ${id}`,
    act: vi.fn(),
    readerIds: null,
    openActions: vi.fn(),
    ...over,
  };
}

/** The photos message `c1` was sent with, each as its upload ends. */
const sentWith = (
  ...photos: (Partial<NewStagedPhoto> & { uri?: string })[]
): Promise<void> =>
  act(async () => {
    stagePhotos(
      "sent:c1",
      photos.map(({ uri, ...photo }) => ({
        ...pickedPhoto(uri, { width: 400, height: 300 }),
        upload: () => new Promise(() => undefined),
        ...photo,
      })),
      stagedPhotosEra(),
    );
  });
const landed = (filename: string): NewStagedPhoto["ended"] => ({
  status: "attached",
  attachment: {
    storagePath: filename,
    filename,
    contentType: "image/jpeg",
    byteSize: 2048,
  },
});
const failedToGoUp: NewStagedPhoto["ended"] = {
  status: "refused",
  reason: "No answer.",
  retryable: true,
};

let tree: ReactTestRenderer | undefined;

function draw(row: ChatMessage, over: Partial<RowKit> = {}, tombstone = false) {
  act(() => {
    tree = create(
      <OnBackground.Provider value={false}>
        <MentionChipTargetsContext.Provider
          value={{ members: [], roleNames: [] }}
        >
          <MessageRow
            message={row}
            startsRun
            endsRun
            tombstone={tombstone}
            kit={kit(over)}
          />
        </MentionChipTargetsContext.Provider>
      </OnBackground.Provider>,
    );
  });
  return tree!;
}

const byTestId = (drawn: ReactTestRenderer, id: string) =>
  drawn.root.findAll(
    (node) => node.props.testID === id && typeof node.type === "string",
  );

/** The row: the one element a screen reader lands on. */
const rowOf = (drawn: ReactTestRenderer) =>
  drawn.root.findAll(
    (node) =>
      typeof node.type === "string" &&
      node.props.testID === "message-frame.row",
  )[0]!;

/** The viewer's Save, by its label. */
const saveButtons = (drawn: ReactTestRenderer) =>
  drawn.root.findAll(
    (node) =>
      typeof node.type === "string" &&
      node.props.accessibilityLabel === "Save to Photos" &&
      typeof node.props.onPress === "function",
  );

beforeEach(() => {
  state.calls = [];
  state.result = { isPending: true, data: undefined };
  state.autoplay = true;
  state.toasts = [];
  state.copied = [];
  state.canSave = true;
  state.saved = [];
  state.saveOutcome = { kind: "saved", saved: 1 };
  state.drawsPdf = true;
  state.offline = false;
  dropAllStagedPhotos();
  vi.mocked(WebBrowser.openBrowserAsync).mockClear();
  vi.mocked(openLinkedPath).mockClear();
});

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("a message's photos and files on the phone (#7570)", () => {
  it("reads nothing for a message with no files", () => {
    const drawn = draw(message({ content: "hello" }));
    expect(state.calls).toEqual([]);
    expect(byTestId(drawn, "message-files.photos")).toHaveLength(0);
  });

  it("reads nothing while the message is still sending, and holds its room", () => {
    const drawn = draw(
      message({ attachment_count: 2, _status: "pending" } as never),
    );
    expect(state.calls.every((call) => !call.enabled)).toBe(true);
    expect(byTestId(drawn, "message-files.all")).toHaveLength(1);
    expect(byTestId(drawn, "message-files.photo")).toHaveLength(2);
  });

  it("dims their room while the message sends, and never the sender's own photos (#9543)", async () => {
    const dimmed = (_status: string) => {
      const drawn = draw(message({ attachment_count: 1, _status } as never));
      const [all] = byTestId(drawn, "message-files.all");
      return flatStyle(all!.props.style).opacity;
    };
    expect(dimmed("pending")).toBe(opacity.inFlight);
    expect(dimmed("failed")).toBeUndefined();
    await sentWith({});
    expect(dimmed("pending")).toBeUndefined();
  });

  it("draws the sender's own photos from the phone, each under its own ring until it is in (#9543)", async () => {
    await sentWith({ uri: "file:///a.jpg", ended: landed("a.jpg") }, {});
    const drawn = draw(
      message({ attachment_count: 2, _status: "pending" } as never),
    );
    const [first, second] = byTestId(drawn, "message-files.photo");
    expect(first!.findByType("ExpoImage" as never).props.source).toEqual({
      uri: "file:///a.jpg",
      cacheKey: undefined,
    });
    expect(first!.findAllByType(ProgressRing)).toHaveLength(0);
    expect(second!.findAllByType(ProgressRing)).toHaveLength(1);
    // The press and hold is the row's, for its Delete.
    expect(second!.props.onLongPress).toBeUndefined();
  });

  it("turns no ring while the phone has no signal", async () => {
    state.offline = true;
    await sentWith({});
    const drawn = draw(
      message({ attachment_count: 1, _status: "pending" } as never),
    );
    expect(drawn.root.findAllByType(ProgressRing)).toHaveLength(0);
  });

  it("tries a photo that failed again from its own picture", async () => {
    await sentWith({ ended: landed("a.jpg") }, { ended: failedToGoUp });
    const retry = vi.fn();
    const drawn = draw(
      message({ attachment_count: 2, _status: "failed" } as never),
      { retry },
    );
    const [first, second] = byTestId(drawn, "message-files.photo");
    expect(first!.props.onPress).toBeUndefined();
    expect(second!.props.accessibilityLabel).toBe(
      COMPOSER_WORDS.uploadFailed(uploadName(1)),
    );
    act(() => second!.props.onPress());
    expect(retry).toHaveBeenCalledWith(
      expect.objectContaining({ client_message_id: "c1" }),
    );
  });

  it("holds each photo's own box, with its blur, until the read lands", () => {
    const drawn = draw(
      message({
        attachment_count: 2,
        attachment_photos: [{ width: 1600, height: 800, thumbhash: THUMBHASH }],
      }),
    );
    expect(state.calls.at(-1)).toEqual({
      channelId: "ch1",
      messageId: "m1",
      enabled: true,
    });
    const [photo] = byTestId(drawn, "message-files.photo");
    expect(flatStyle(photo!.props.style)).toMatchObject({
      width: size.photoAlone,
      aspectRatio: 2,
    });
    const blur = drawn.root.findByType("ExpoImage" as never);
    expect(blur.props.placeholder).toEqual({ thumbhash: THUMBHASH });
    expect(blur.props.source).toBeUndefined();
    // The one file that isn't a photo is a file row's frame.
    expect(byTestId(drawn, "message-files.file")).toHaveLength(1);
  });

  it("draws up to three squares for an older message with no geometry", () => {
    const drawn = draw(message({ attachment_count: 5 }));
    const photos = byTestId(drawn, "message-files.photo");
    expect(photos).toHaveLength(3);
    expect(flatStyle(photos[0]!.props.style)).toMatchObject({
      width: size.photo,
      height: size.photo,
    });
  });

  it("draws a photo-only message's photos with no empty bubble, and opens them full screen", () => {
    state.result = {
      isPending: false,
      data: [file("a", "IMG_1.jpg"), file("b", "IMG_2.jpg")],
    };
    const drawn = draw(message({ attachment_count: 2 }), {
      density: "bubbles",
    });
    expect(bubblesOf(drawn.root, "theirs")).toHaveLength(0);
    const photos = byTestId(drawn, "message-files.photo");
    expect(photos).toHaveLength(2);
    expect(flatStyle(photos[0]!.props.style)).toMatchObject({
      width: size.photo,
      height: size.photo,
    });
    const image = photos[0]!.findByType("ExpoImage" as never);
    expect(image.props.source).toEqual({
      uri: "https://files.example/a-preview",
      cacheKey: "chat-photo:a:preview",
    });
    expect(photos[1]!.props.accessibilityLabel).toBe(
      MESSAGE_WORDS.openPhoto("IMG_2.jpg"),
    );

    act(() => photos[1]!.props.onPress());
    const viewer = byTestId(drawn, "photo-viewer");
    expect(viewer).toHaveLength(1);
    expect(screenText(drawn)).toContain(MESSAGE_WORDS.photoPlace(2, 2));
  });

  it("pages the viewer with a screen reader's actions, and closes it", () => {
    state.result = {
      isPending: false,
      data: [file("a", "IMG_1.jpg"), file("b", "IMG_2.jpg")],
    };
    const drawn = draw(message({ attachment_count: 2 }));
    const row = rowOf(drawn);
    expect(row.props.accessibilityLabel).toContain("2 photos");
    act(() =>
      row.props.onAccessibilityAction({
        nativeEvent: { actionName: "open-file:0" },
      }),
    );
    expect(screenText(drawn)).toContain(MESSAGE_WORDS.photoPlace(1, 2));
    const pager = drawn.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityActions?.[0]?.name === "previous",
    )[0]!;
    act(() =>
      pager.props.onAccessibilityAction({
        nativeEvent: { actionName: "next" },
      }),
    );
    expect(screenText(drawn)).toContain(MESSAGE_WORDS.photoPlace(2, 2));
    const close = drawn.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === "Close this photo",
    )[0]!;
    act(() => close.props.onPress());
    expect(byTestId(drawn, "photo-viewer")).toHaveLength(0);
  });

  it("saves the photo shown to Photos from the viewer's glass bar, dated when it was sent (#6770)", async () => {
    state.result = {
      isPending: false,
      data: [file("a", "IMG_1.jpg"), file("b", "IMG_2.jpg")],
    };
    const drawn = draw(message({ attachment_count: 2 }));
    act(() => byTestId(drawn, "message-files.photo")[1]!.props.onPress());
    const save = saveButtons(drawn);
    expect(save).toHaveLength(1);
    await act(async () => save[0]!.props.onPress());
    expect(state.saved).toEqual([
      {
        id: "b",
        url: "https://files.example/b",
        filename: "IMG_2.jpg",
        contentType: "image/jpeg",
        sentAt: "2026-12-04T18:00:00Z",
      },
    ]);
    expect(state.toasts).toContain("Saved to Photos");
  });

  it("says why a save from the viewer failed", async () => {
    state.result = { isPending: false, data: [file("a", "IMG_1.jpg")] };
    state.saveOutcome = { kind: "failed" };
    const drawn = draw(message({ attachment_count: 1 }));
    act(() => byTestId(drawn, "message-files.photo")[0]!.props.onPress());
    await act(async () => saveButtons(drawn)[0]!.props.onPress());
    expect(state.toasts).toContain("Couldn't save.");
  });

  it("draws no Save in the viewer on a build without the media library", () => {
    state.canSave = false;
    state.result = { isPending: false, data: [file("a", "IMG_1.jpg")] };
    const drawn = draw(message({ attachment_count: 1 }));
    act(() => byTestId(drawn, "message-files.photo")[0]!.props.onPress());
    expect(byTestId(drawn, "photo-viewer")).toHaveLength(1);
    expect(saveButtons(drawn)).toHaveLength(0);
  });

  it("draws a file as a row with its name and size", () => {
    state.result = { isPending: false, data: [file("d", "minutes.pdf", PDF)] };
    const drawn = draw(message({ content: "Notes", attachment_count: 1 }));
    expect(screenText(drawn)).toContain("minutes.pdf");
    expect(screenText(drawn)).toContain("2 KB");
    expect(rowOf(drawn).props.accessibilityLabel).toContain("minutes.pdf");
  });

  const press = (pressed: MessageAttachment) => {
    state.result = { isPending: false, data: [pressed] };
    const drawn = draw(message({ attachment_count: 1 }));
    act(() => byTestId(drawn, "message-files.file")[0]!.props.onPress());
  };

  it.each([
    ["a PDF", file("d", "minutes.pdf", PDF)],
    [
      "a PDF sent with no type",
      file("d", "Minutes.PDF", { ...PDF, content_type: null }),
    ],
    ["a PDF of unknown size", file("d", "a.pdf", { ...PDF, byte_size: null })],
  ])("opens %s in Frapp's own viewer, never the browser", (_, pdf) => {
    press(pdf);
    expect(openLinkedPath).toHaveBeenCalledWith(
      "/chat-file?channel=ch1&message=m1&file=d",
    );
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
  });

  it.each([
    [
      "a file the viewer doesn't draw",
      true,
      file("d", "budget.xlsx", {
        content_type:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    ],
    [
      "a PDF too large to draw",
      true,
      file("d", "a.pdf", { ...PDF, byte_size: 60 * 1024 * 1024 }),
    ],
    ["a PDF this build can't draw", false, file("d", "a.pdf", PDF)],
  ])("opens the link of %s", (_, drawsPdf, other) => {
    state.drawsPdf = drawsPdf;
    press(other);
    expect(openLinkedPath).not.toHaveBeenCalled();
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      "https://files.example/d",
    );
  });

  it("passes the row's press and hold on from a photo, naming it, so its sheet can copy it (#8634)", () => {
    state.result = {
      isPending: false,
      data: [file("a", "IMG_1.jpg"), file("b", "IMG_2.jpg")],
    };
    const openActions = vi.fn();
    const drawn = draw(message({ attachment_count: 2 }), { openActions });
    act(() => byTestId(drawn, "message-files.photo")[1]!.props.onLongPress());
    expect(openActions).toHaveBeenCalledTimes(1);
    expect(openActions).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m1" }),
      // The row's own view, which these tests draw none of.
      null,
      "b",
    );
  });

  it("copies the photo shown from the viewer's glass bar, beside Save (#8634)", async () => {
    state.result = {
      isPending: false,
      data: [file("a", "IMG_1.jpg"), file("b", "IMG_2.jpg")],
    };
    const drawn = draw(message({ attachment_count: 2 }));
    act(() => byTestId(drawn, "message-files.photo")[1]!.props.onPress());
    const bar = drawn.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          typeof node.props.onPress === "function" &&
          typeof node.props.accessibilityLabel === "string",
      )
      .filter((node) =>
        [PHOTOS_COPY.copyImage, "Save to Photos"].includes(
          node.props.accessibilityLabel,
        ),
      );
    expect(bar.map((node) => node.props.accessibilityLabel)).toEqual([
      PHOTOS_COPY.copyImage,
      "Save to Photos",
    ]);
    await act(async () => bar[0]!.props.onPress());
    expect(state.copied).toEqual([
      {
        id: "b",
        url: "https://files.example/b",
        contentType: "image/jpeg",
      },
    ]);
  });

  it("fits a lone photo inside the lone photo's box at its own shape", () => {
    state.result = {
      isPending: false,
      data: [file("a", "IMG_1.jpg", { width: 600, height: 1200 })],
    };
    const drawn = draw(message({ attachment_count: 1 }));
    expect(
      flatStyle(byTestId(drawn, "message-files.photo")[0]!.props.style),
    ).toMatchObject({ width: size.photoAlone / 2, aspectRatio: 0.5 });
    expect(rowOf(drawn).props.accessibilityLabel).toContain("Photo");
  });

  it("says so when the first read fails", () => {
    state.result = { isPending: false, data: undefined };
    const drawn = draw(message({ attachment_count: 3 }));
    expect(screenText(drawn)).toContain(MESSAGE_WORDS.filesFailed(3));
  });

  it("draws no files on a deleted message", () => {
    state.result = { isPending: false, data: [file("a", "IMG_1.jpg")] };
    const drawn = draw(message({ attachment_count: 1, is_deleted: true }));
    expect(state.calls).toEqual([]);
    expect(byTestId(drawn, "message-files.photo")).toHaveLength(0);
  });

  it("puts the viewer's own photos on the right in Bubbles", () => {
    state.result = { isPending: false, data: [file("a", "IMG_1.jpg")] };
    const drawn = draw(message({ attachment_count: 1, sender_id: "u2" }), {
      density: "bubbles",
    });
    expect(
      flatStyle(byTestId(drawn, "message-files.photos")[0]!.props.style),
    ).toMatchObject({ justifyContent: "flex-end" });
  });
});

describe("what review asked of the phone's files (#7570)", () => {
  it("draws no files or GIF on a blocked member's one-liner", () => {
    state.result = { isPending: false, data: [file("a", "IMG_1.jpg")] };
    const drawn = draw(
      message({
        attachment_count: 1,
        gif: {
          provider: "klipy",
          id: "g1",
          title: "",
          url: "https://media.example/g1.webp",
          width: 10,
          height: 10,
        },
      }),
      {},
      true,
    );
    expect(state.calls).toEqual([]);
    expect(byTestId(drawn, "message-files.photo")).toHaveLength(0);
    expect(byTestId(drawn, "message-files.photo")).toHaveLength(0);
  });

  it("draws no blur from a hash the decoder can't read", () => {
    const drawn = draw(
      message({
        attachment_count: 1,
        attachment_photos: [{ width: 10, height: 10, thumbhash: "AAAA" }],
      }),
    );
    expect(drawn.root.findAllByType("ExpoImage" as never)).toHaveLength(0);
  });

  it("holds no empty row of photos above a file still on its way", () => {
    const drawn = draw(message({ attachment_count: 1, attachment_photos: [] }));
    expect(byTestId(drawn, "message-files.photos")).toHaveLength(0);
    expect(byTestId(drawn, "message-files.file")).toHaveLength(1);
  });

  it("leaves a photo still on its way to the row's press and hold", () => {
    const drawn = draw(message({ attachment_count: 1 }));
    const [photo] = byTestId(drawn, "message-files.photo");
    expect(photo!.props.onLongPress).toBeUndefined();
    expect(photo!.props.onPress).toBeUndefined();
  });

  it("keeps drawing the sender's own photo from the phone once it is sent, and falls back to the server's when that file is gone", async () => {
    await sentWith({ ended: landed("IMG_1.jpg") });
    state.result = { isPending: false, data: [file("a", "IMG_1.jpg")] };
    const drawn = draw(message({ attachment_count: 1 }));
    const image = () =>
      byTestId(drawn, "message-files.photo")[0]!.findByType(
        "ExpoImage" as never,
      );
    expect(image().props.source).toEqual({ uri: "file:///a.jpg" });
    act(() => image().props.onError());
    expect(image().props.source).toEqual({
      uri: "https://files.example/a",
      cacheKey: "chat-photo:a:original",
    });
  });

  it("falls back to the original when a preview copy won't load", () => {
    state.result = { isPending: false, data: [file("a", "IMG_1.jpg")] };
    const drawn = draw(message({ attachment_count: 1 }));
    const image = () =>
      byTestId(drawn, "message-files.photo")[0]!.findByType(
        "ExpoImage" as never,
      );
    act(() => image().props.onError());
    expect(image().props.source.uri).toBe("https://files.example/a");
  });

  it("follows a swipe in the viewer, and says when a photo won't load", () => {
    state.result = {
      isPending: false,
      data: [file("a", "IMG_1.jpg"), file("b", "IMG_2.jpg")],
    };
    const drawn = draw(message({ attachment_count: 2 }));
    act(() => byTestId(drawn, "message-files.photo")[0]!.props.onPress());
    const pager = drawn.root.findByType("ScrollView" as never);
    // A page has a height; the space held for photos not drawn has none.
    const page = pager
      .findAll((node) => (node.type as unknown) === "View" && node.props.style)
      .map((node) => flatStyle(node.props.style))
      .find((style) => style.height !== undefined)!.width as number;
    act(() =>
      pager.props.onMomentumScrollEnd({
        nativeEvent: { contentOffset: { x: page, y: 0 } },
      }),
    );
    expect(screenText(drawn)).toContain(MESSAGE_WORDS.photoPlace(2, 2));
    const original = pager.findAll(
      (node) =>
        (node.type as unknown) === "ExpoImage" &&
        node.props.source?.uri === "https://files.example/b",
    )[0]!;
    act(() => original.props.onError());
    expect(screenText(drawn)).toContain("Couldn't load this photo.");
  });

  it("says so when a file won't open, and opens one at a time", async () => {
    vi.mocked(WebBrowser.openBrowserAsync)
      .mockImplementationOnce(() => Promise.reject(new Error("no browser")))
      .mockImplementationOnce(() => new Promise(() => undefined));
    state.result = {
      isPending: false,
      data: [file("d", "notes.txt", { content_type: "text/plain" })],
    };
    const drawn = draw(message({ attachment_count: 1 }));
    const row = () => byTestId(drawn, "message-files.file")[0]!;
    await act(async () => row().props.onPress());
    expect(state.toasts).toEqual([MESSAGE_WORDS.fileOpenFailed]);
    await act(async () => row().props.onPress());
    await act(async () => row().props.onPress());
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledTimes(2);
  });
});

describe("a GIF message on the phone (#7570)", () => {
  const gif = {
    provider: "klipy",
    id: "g1",
    title: "Happy dance",
    url: "https://media.example/g1.webp",
    width: 480,
    height: 240,
  };

  it("draws the GIF at its shape, playing, and reads it in the row's label", () => {
    const drawn = draw(message({ gif }));
    const [tile] = byTestId(drawn, "message-files.photo");
    expect(flatStyle(tile!.props.style)).toMatchObject({
      width: size.photoAlone,
      aspectRatio: 2,
    });
    expect(tile!.findByType("ExpoImage" as never).props.autoplay).toBe(true);
    expect(rowOf(drawn).props.accessibilityLabel).toContain(
      MESSAGE_WORDS.gif("Happy dance"),
    );
    expect(byTestId(drawn, "picture-mark.frame")).toHaveLength(0);
  });

  it("holds still under its mark with Play GIFs automatically off, and a tap plays it", () => {
    state.autoplay = false;
    const drawn = draw(message({ gif }));
    const [tile] = byTestId(drawn, "message-files.photo");
    expect(tile!.findByType("ExpoImage" as never).props.autoplay).toBe(false);
    expect(byTestId(drawn, "picture-mark.frame")).toHaveLength(1);
    act(() => tile!.props.onPress());
    expect(byTestId(drawn, "picture-mark.frame")).toHaveLength(0);
  });

  it("offers a still GIF's play and pause to a screen reader on the row", () => {
    state.autoplay = false;
    const drawn = draw(message({ gif }));
    const actions = () =>
      (rowOf(drawn).props.accessibilityActions ?? []) as {
        name: string;
        label: string;
      }[];
    expect(actions()).toContainEqual({
      name: "toggle-gif",
      label: MESSAGE_WORDS.playGifAction,
    });
    act(() =>
      rowOf(drawn).props.onAccessibilityAction({
        nativeEvent: { actionName: "toggle-gif" },
      }),
    );
    expect(byTestId(drawn, "picture-mark.frame")).toHaveLength(0);
    expect(actions()).toContainEqual({
      name: "toggle-gif",
      label: MESSAGE_WORDS.pauseGifAction,
    });
  });

  it("offers none while GIFs play on their own", () => {
    const drawn = draw(message({ gif }));
    expect(
      (rowOf(drawn).props.accessibilityActions ?? []).map(
        (action: { name: string }) => action.name,
      ),
    ).not.toContain("toggle-gif");
  });
});
