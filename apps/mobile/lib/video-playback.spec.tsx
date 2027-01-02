import { createElement } from "react";
import { Platform } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import * as Sentry from "@sentry/react-native";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";

const events = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock("@repo/observability/identified-posthog", () => ({
  captureUiEvent: (name: string, facts: Record<string, unknown>) =>
    events.push({ name, ...facts }),
}));

import {
  canPlayVideos,
  playsVideo,
  setVideoPlaybackLoaderForTests,
  VideoPlayback,
} from "./video-playback";
import type { VideoPlaybackModule } from "./video-playback-types";

type Heard = (change: never) => void;

/** `expo-video`'s player, as far as the app drives it. */
function fakePlayer() {
  const heard = new Map<string, Set<Heard>>();
  const player = {
    currentTime: 0,
    sources: [] as string[],
    play: vi.fn(),
    pause: vi.fn(),
    replaceAsync: vi.fn(async (source: { uri: string }) => {
      player.sources.push(source.uri);
      player.currentTime = 0;
    }),
    addListener: (event: string, listener: Heard) => {
      const all = heard.get(event) ?? new Set();
      heard.set(event, all.add(listener));
      return { remove: () => void all.delete(listener) };
    },
    tell: (event: string, change: unknown) =>
      heard.get(event)?.forEach((listener) => listener(change as never)),
    listeners: () =>
      [...heard.values()].reduce((count, all) => count + all.size, 0),
  };
  return player;
}

let player: ReturnType<typeof fakePlayer>;

function withPlayer() {
  player = fakePlayer();
  setVideoPlaybackLoaderForTests(
    () =>
      ({
        useVideoPlayer: (
          source: { uri: string },
          setup?: (made: unknown) => void,
        ) => {
          if (player.sources.length === 0) {
            player.sources.push(source.uri);
            setup?.(player);
          }
          return player;
        },
        VideoView: (props: object) => createElement("VideoView", props),
      }) as unknown as VideoPlaybackModule,
  );
}

function shown(props: Partial<Parameters<typeof VideoPlayback>[0]> = {}): {
  tree: ReactTestRenderer;
  onFailed: Mock<() => void>;
} {
  const onFailed = vi.fn<() => void>();
  let tree: ReactTestRenderer;
  act(() => {
    tree = create(
      <VideoPlayback
        uri="https://files.test/clip?token=old"
        contentType="video/mp4"
        label="clip.mp4"
        autoPlay
        onFailed={onFailed}
        {...props}
      />,
    );
  });
  return { tree: tree!, onFailed };
}

/** The player stops on an error, and whatever it asked for settles. */
const breaks = (at = 0) =>
  act(async () => {
    player.currentTime = at;
    player.tell("statusChange", {
      status: "error",
      error: { message: "The link is no good" },
    });
  });

beforeEach(() => {
  events.length = 0;
  vi.mocked(Sentry.captureMessage).mockClear();
  withPlayer();
});

afterEach(() => {
  setVideoPlaybackLoaderForTests(null);
  vi.restoreAllMocks();
});

describe("which videos this phone plays", () => {
  it("plays what chat takes as a video, and nothing else", () => {
    vi.spyOn(Platform, "OS", "get").mockReturnValue("android");
    expect(playsVideo("video/mp4")).toBe(true);
    expect(playsVideo("video/quicktime")).toBe(true);
    expect(playsVideo("video/webm")).toBe(true);
    expect(playsVideo("video/x-matroska")).toBe(false);
    expect(playsVideo("image/jpeg")).toBe(false);
    expect(playsVideo(null)).toBe(false);
  });

  it("leaves a WebM as a file on an iPhone, whose player can't decode one", () => {
    vi.spyOn(Platform, "OS", "get").mockReturnValue("ios");
    expect(playsVideo("video/webm")).toBe(false);
    expect(playsVideo("video/webm; codecs=vp9")).toBe(false);
    expect(playsVideo("video/mp4")).toBe(true);
  });

  it("plays none on a build without the player", () => {
    setVideoPlaybackLoaderForTests(() => null);
    expect(canPlayVideos()).toBe(false);
    expect(playsVideo("video/mp4")).toBe(false);
    expect(shown().tree.toJSON()).toBeNull();
  });
});

describe("a video in the viewer", () => {
  it("plays by itself when it was pressed, under the phone's own controls", () => {
    const { tree } = shown();
    expect(player.play).toHaveBeenCalledTimes(1);
    const view = tree.root.findByType("VideoView" as never);
    expect(view.props).toMatchObject({
      nativeControls: true,
      contentFit: "contain",
      allowsPictureInPicture: false,
      accessibilityLabel: "clip.mp4",
    });
  });

  it("waits for its own play when it was paged to", () => {
    shown({ autoPlay: false });
    expect(player.play).not.toHaveBeenCalled();
  });

  it("keeps the link it started with when the message's links are read again", () => {
    const { tree, onFailed } = shown();
    act(() => {
      tree.update(
        <VideoPlayback
          uri="https://files.test/clip?token=new"
          contentType="video/mp4"
          label="clip.mp4"
          autoPlay
          onFailed={onFailed}
        />,
      );
    });
    expect(player.sources).toEqual(["https://files.test/clip?token=old"]);
  });

  it("stops with the page: the player is let go and nothing is heard after", () => {
    const { tree } = shown();
    expect(player.listeners()).toBe(2);
    act(() => tree.unmount());
    expect(player.listeners()).toBe(0);
  });
});

describe("a video whose link expired", () => {
  it("asks for a fresh link once and goes on from where it was", async () => {
    const refresh = vi.fn(async () => "https://files.test/clip?token=new");
    const { onFailed } = shown({ refresh });
    player.play.mockClear();
    await breaks(42);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(player.sources.at(-1)).toBe("https://files.test/clip?token=new");
    expect(player.currentTime).toBe(42);
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(onFailed).not.toHaveBeenCalled();
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it("says so when the fresh link fails too", async () => {
    const refresh = vi.fn(async () => "https://files.test/clip?token=new");
    const { onFailed } = shown({ refresh });
    await breaks(42);
    await breaks(42);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onFailed).toHaveBeenCalledTimes(1);
  });

  it("asks again for one that played on and expired again", async () => {
    const refresh = vi.fn(
      async () => `https://files.test/${refresh.mock.calls.length}`,
    );
    const { onFailed } = shown({ refresh });
    await breaks(10);
    act(() => player.tell("playingChange", { isPlaying: true }));
    await breaks(90);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(player.currentTime).toBe(90);
    expect(onFailed).not.toHaveBeenCalled();
  });

  it.each([
    ["no fresh link", async () => null],
    ["the same link", async () => "https://files.test/clip?token=old"],
    [
      "a read that failed",
      async () => {
        throw new Error("offline");
      },
    ],
  ])("says so with %s", async (_, refresh) => {
    const { onFailed } = shown({ refresh });
    await breaks();
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(player.replaceAsync).not.toHaveBeenCalled();
  });

  it("says so at once where nothing can read the links again", async () => {
    const { onFailed } = shown();
    await breaks();
    expect(onFailed).toHaveBeenCalledTimes(1);
  });

  it("says nothing for a page that was left while the link was read", async () => {
    let land: (link: string) => void = () => {};
    const refresh = () => new Promise<string>((resolve) => (land = resolve));
    const { tree, onFailed } = shown({ refresh });
    await breaks();
    act(() => tree.unmount());
    await act(async () => land("https://files.test/clip?token=new"));
    expect(player.replaceAsync).not.toHaveBeenCalled();
    expect(onFailed).not.toHaveBeenCalled();
  });
});

describe("how playing a video went is recorded", () => {
  it("as shown once it can play, by its type and never its name", () => {
    shown();
    act(() => player.tell("statusChange", { status: "readyToPlay" }));
    expect(events).toEqual([
      expect.objectContaining({
        name: "file-opened",
        way: "viewer",
        from: "chat",
        type: "mp4",
        outcome: "shown",
      }),
    ]);
    expect(JSON.stringify(events)).not.toContain("clip");
  });

  it("as left when the member goes on before it came", () => {
    const { tree } = shown();
    act(() => tree.unmount());
    expect(events).toEqual([expect.objectContaining({ outcome: "left" })]);
  });

  it("as failed, and to Sentry with the player's reason", async () => {
    shown({ contentType: "video/quicktime" });
    await breaks();
    expect(events).toEqual([
      expect.objectContaining({
        outcome: "failed",
        type: "mov",
        code: "playback",
      }),
    ]);
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      "A chat video couldn't be played",
      expect.objectContaining({
        level: "warning",
        tags: { "video.type": "mov" },
        extra: { reason: "The link is no good", retried: false },
      }),
    );
  });

  it("as lost when it stops after it was playing and no fresh link helps", async () => {
    shown({ refresh: async () => "https://files.test/clip?token=new" });
    act(() => player.tell("statusChange", { status: "readyToPlay" }));
    await breaks(5);
    await breaks(5);
    expect(events.map(({ outcome, code }) => [outcome, code])).toEqual([
      ["shown", undefined],
      ["lost", "after-fresh-link"],
    ]);
  });
});
