import { createElement } from "react";
import { Platform } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import type { MessageAttachment } from "@repo/hooks";

const state = vi.hoisted(() => ({
  result: { isPending: true, data: undefined } as {
    isPending: boolean;
    data: readonly unknown[] | undefined;
  },
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: false }),
}));
vi.mock("./open-link", () => ({ openLinkedPath: vi.fn() }));
vi.mock("../resources/pdf-file", () => ({ canDrawPdf: () => true }));
vi.mock("@repo/hooks", () => ({
  useAutoplayGifs: () => true,
  useMessageAttachments: (_channel: string, _id: string, enabled: boolean) =>
    enabled ? state.result : { isPending: true, data: undefined },
}));

import { COMPOSER_WORDS, MESSAGE_WORDS } from "@repo/validation";
import {
  dropAllStagedPhotos,
  stagedPhotosEra,
  stagePhotos,
} from "@/lib/chat/staged-photos";
import { setVideoPlaybackLoaderForTests } from "@/lib/video-playback";
import type { VideoPlaybackModule } from "@/lib/video-playback-types";
import { pickedPhoto } from "@/test/picked-photo";
import { screenText } from "@/test/screen-text";
import {
  isMessageMedia,
  MessageAttachments,
  spokenFiles,
} from "./message-files";
import { fileActions } from "./row-actions";

const THUMBHASH = "1QcSHQRnh493V4dIh4eXh1h4kJUI";

function message(extra: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    client_message_id: "c1",
    channel_id: "ch1",
    attachment_count: 1,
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

const video = (
  id: string,
  filename: string,
  extra: Partial<MessageAttachment> = {},
) =>
  file(id, filename, {
    content_type: "video/mp4",
    duration_seconds: 42,
    ...extra,
  });

let tree: ReactTestRenderer | undefined;
const opened: string[] = [];
const held: string[] = [];

function draw(row: ChatMessage, read?: readonly MessageAttachment[]) {
  state.result = read
    ? { isPending: false, data: read }
    : { isPending: true, data: undefined };
  act(() => {
    tree = create(
      <MessageAttachments
        message={row}
        own={false}
        onRead={() => {}}
        onOpenPhoto={(id) => opened.push(id)}
        onHoldFile={(id) => held.push(id)}
        onRetry={() => {}}
      />,
    );
  });
  return tree!;
}

const byTestId = (drawn: ReactTestRenderer, id: string) =>
  drawn.root.findAll(
    (node) => node.props.testID === id && typeof node.type === "string",
  );
const tiles = (drawn: ReactTestRenderer) =>
  byTestId(drawn, "message-files.photo");
const fileRows = (drawn: ReactTestRenderer) =>
  byTestId(drawn, "message-files.file");
const picturesIn = (drawn: ReactTestRenderer) =>
  drawn.root
    .findAllByType("ExpoImage" as never)
    .map(({ props }) => props.source?.uri ?? null);
const playMarks = (drawn: ReactTestRenderer) =>
  byTestId(drawn, "play-mark.frame");

/** A build with the player, on this platform. */
function plays(os: "ios" | "android" = "ios") {
  vi.spyOn(Platform, "OS", "get").mockReturnValue(os);
  setVideoPlaybackLoaderForTests(
    () =>
      ({
        useVideoPlayer: vi.fn(),
        VideoView: () => createElement("VideoView"),
      }) as unknown as VideoPlaybackModule,
  );
}

beforeEach(() => {
  opened.length = 0;
  held.length = 0;
  dropAllStagedPhotos();
  plays();
});

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  setVideoPlaybackLoaderForTests(null);
  vi.restoreAllMocks();
});

describe("a received video on the phone (#9544)", () => {
  it("sits with the photos in the message's own order, under a play mark and its length", () => {
    const drawn = draw(message({ attachment_count: 3 }), [
      file("a", "a.jpg"),
      video("v", "clip.mp4"),
      file("b", "b.jpg"),
    ]);
    expect(tiles(drawn).map(({ props }) => props.accessibilityLabel)).toEqual([
      MESSAGE_WORDS.openPhoto("a.jpg"),
      MESSAGE_WORDS.playVideo("clip.mp4", "0:42"),
      MESSAGE_WORDS.openPhoto("b.jpg"),
    ]);
    expect(playMarks(drawn)).toHaveLength(1);
    expect(screenText(drawn)).toContain("0:42");
    expect(fileRows(drawn)).toHaveLength(0);
  });

  it("draws its first frame, never the video", () => {
    const drawn = draw(message(), [video("v", "clip.mp4")]);
    expect(picturesIn(drawn)).toEqual(["https://files.example/v-preview"]);
    expect(JSON.stringify(drawn.toJSON())).not.toContain(
      'https://files.example/v"',
    );
  });

  it("is its blur with no first frame, and still never the video", () => {
    const drawn = draw(message(), [
      video("v", "clip.mp4", { preview_url: null }),
    ]);
    const [blur] = drawn.root.findAllByType("ExpoImage" as never);
    expect(blur!.props.placeholder).toEqual({ thumbhash: THUMBHASH });
    expect(blur!.props.source).toBeUndefined();
    expect(playMarks(drawn)).toHaveLength(1);
  });

  it("has no length where none was recorded", () => {
    const drawn = draw(message(), [
      video("v", "clip.mp4", { duration_seconds: undefined }),
    ]);
    expect(tiles(drawn)[0]!.props.accessibilityLabel).toBe(
      MESSAGE_WORDS.playVideo("clip.mp4", null),
    );
  });

  it("opens the viewer on a tap, and the message's sheet on a press and hold", () => {
    const drawn = draw(message(), [video("v", "clip.mp4")]);
    act(() => tiles(drawn)[0]!.props.onPress());
    act(() => tiles(drawn)[0]!.props.onLongPress());
    expect(opened).toEqual(["v"]);
    expect(held).toEqual(["v"]);
  });

  it("stays a file row where this phone can't play it", () => {
    const webm = video("w", "screen.webm", { content_type: "video/webm" });
    const mkv = video("k", "film.mkv", { content_type: "video/x-matroska" });
    const onPhone = draw(message({ attachment_count: 2 }), [webm, mkv]);
    expect(tiles(onPhone)).toHaveLength(0);
    expect(fileRows(onPhone)).toHaveLength(2);
    expect(screenText(onPhone)).toContain("screen.webm");
    act(() => tree?.unmount());

    // Android's player has a WebM decoder.
    plays("android");
    const onAndroid = draw(message({ attachment_count: 2 }), [webm, mkv]);
    expect(tiles(onAndroid)).toHaveLength(1);
    expect(fileRows(onAndroid)).toHaveLength(1);
  });

  it("stays a file row on a build without the player", () => {
    setVideoPlaybackLoaderForTests(() => null);
    const clip = video("v", "clip.mp4");
    const drawn = draw(message({ attachment_count: 2 }), [
      file("a", "a.jpg"),
      clip,
    ]);
    expect(tiles(drawn)).toHaveLength(1);
    expect(fileRows(drawn)).toHaveLength(1);
    expect(isMessageMedia(clip)).toBe(false);
  });
});

describe("the room a message's videos take before they are read", () => {
  const geometry = (seconds: number | null) => ({
    width: 720,
    height: 1280,
    thumbhash: THUMBHASH,
    seconds,
  });

  it("is each video's own shape and blur, with its length", () => {
    const drawn = draw(message({ attachment_videos: [geometry(75)] } as never));
    const [tile] = tiles(drawn);
    expect(tile!.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ aspectRatio: 720 / 1280 }),
      ]),
    );
    expect(
      drawn.root.findByType("ExpoImage" as never).props.placeholder,
    ).toEqual({ thumbhash: THUMBHASH });
    expect(screenText(drawn)).toContain("1:15");
    expect(fileRows(drawn)).toHaveLength(0);
  });

  it("is squares beside the photos, and a row for each file left over", () => {
    const drawn = draw(
      message({
        attachment_count: 4,
        attachment_photos: [{ width: 4, height: 3, thumbhash: null }],
        attachment_videos: [geometry(null), geometry(9)],
      } as never),
    );
    expect(tiles(drawn)).toHaveLength(3);
    expect(fileRows(drawn)).toHaveLength(1);
  });

  it("is a file's row on a build without the player", () => {
    setVideoPlaybackLoaderForTests(() => null);
    const drawn = draw(message({ attachment_videos: [geometry(75)] } as never));
    expect(tiles(drawn)).toHaveLength(0);
    expect(fileRows(drawn)).toHaveLength(1);
  });
});

describe("the sender's own video", () => {
  const going = (over: object = {}) =>
    act(async () => {
      stagePhotos(
        "sent:c1",
        [
          {
            ...pickedPhoto("file:///poster.jpg", { width: 720, height: 1280 }),
            video: { seconds: 75 },
            upload: () => new Promise(() => undefined),
            ...over,
          },
        ],
        stagedPhotosEra(),
      );
    });
  const sending = () => message({ id: "c1", _status: "pending" } as never);

  it("draws its first frame from the phone while it goes up, with its length and its ring", async () => {
    await going();
    const drawn = draw(sending());
    expect(picturesIn(drawn)).toEqual(["file:///poster.jpg"]);
    expect(screenText(drawn)).toContain("1:15");
    expect(byTestId(drawn, "upload-cover.cover")).toHaveLength(1);
    // Nothing to open yet.
    expect(tiles(drawn)[0]!.props.onPress).toBeUndefined();
  });

  it("is an empty tile under its ring until its first frame is drawn", async () => {
    await going({ previewUri: "", video: { seconds: null } });
    const drawn = draw(sending());
    expect(tiles(drawn)).toHaveLength(1);
    expect(picturesIn(drawn)).toEqual([]);
    expect(byTestId(drawn, "upload-cover.cover")).toHaveLength(1);
    expect(screenText(drawn)).not.toContain("0:00");
  });

  it("is pressed to try again once it didn't go up", async () => {
    await going({
      ended: { status: "refused", reason: "No answer.", retryable: true },
    });
    const drawn = draw(sending());
    expect(tiles(drawn)[0]!.props.accessibilityLabel).toBe(
      COMPOSER_WORDS.uploadFailed("Video 1"),
    );
    expect(typeof tiles(drawn)[0]!.props.onPress).toBe("function");
  });

  it("keeps the phone's first frame once the server's copy is read", async () => {
    await going({
      ended: {
        status: "attached",
        attachment: {
          storagePath: "clip.mp4",
          filename: "clip.mp4",
          contentType: "video/mp4",
          byteSize: 2048,
        },
      },
    });
    const drawn = draw(message(), [video("v", "clip.mp4")]);
    expect(picturesIn(drawn)).toEqual(["file:///poster.jpg"]);
    expect(tiles(drawn)[0]!.props.accessibilityLabel).toBe(
      MESSAGE_WORDS.playVideo("clip.mp4", "0:42"),
    );
  });
});

describe("what a message's videos say to a screen reader", () => {
  it("counts them apart from its photos and names its files, once read", () => {
    expect(
      spokenFiles(message({ attachment_count: 4 }), [
        file("a", "a.jpg"),
        video("v", "clip.mp4"),
        video("w", "screen.webm", { content_type: "video/webm" }),
        file("p", "minutes.pdf", { content_type: "application/pdf" }),
      ]),
    ).toBe("Photo, Video, screen.webm, minutes.pdf");
    expect(
      spokenFiles(message({ attachment_count: 2 }), [
        video("v", "clip.mp4"),
        video("u", "two.mp4"),
      ]),
    ).toBe("2 videos");
  });

  it("counts them from the message before the read", () => {
    const row = message({
      attachment_count: 3,
      attachment_photos: [{ width: 4, height: 3, thumbhash: null }],
      attachment_videos: [{ width: 4, height: 3, thumbhash: null, seconds: 5 }],
    } as never);
    expect(spokenFiles(row, null)).toBe("Photo, Video, 1 file");
    setVideoPlaybackLoaderForTests(() => null);
    expect(spokenFiles(row, null)).toBe("Photo, 2 files");
  });

  it("names a video's action as its tile is named", () => {
    const actions = fileActions(
      [file("a", "a.jpg"), video("v", "clip.mp4")],
      () => {},
    );
    expect(actions.map(({ label }) => label)).toEqual([
      MESSAGE_WORDS.openPhoto("a.jpg"),
      MESSAGE_WORDS.playVideo("clip.mp4", "0:42"),
    ]);
  });
});
