/** @vitest-environment jsdom */
import React from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@repo/chat-core/types";
import type { BlockState } from "@repo/chat-core/blocks";
import { FrappThemeProvider } from "@/lib/theme";

// The link preview card on the phone (#4806): the site, the title and the
// description under the body; the image box only while there is an image to
// show; no card on a deleted row. Rendered through the thread's row, so the
// wiring is what is tested.

const CHANNELS = [
  { id: "chan-src", name: "general", type: "PUBLIC" },
  { id: "dm-1", name: "dm-a-b", type: "DM", member_ids: [] },
];

const imageQuery = vi.hoisted(() => ({
  current: { data: "https://storage.example/signed.jpg", isPending: false } as {
    data: string | null | undefined;
    isPending: boolean;
  },
}));

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useAutoplayGifs: () => true,
    useChannels: () => ({ data: CHANNELS, isPending: false }),
    useMessageAttachments: () => ({
      isPending: false,
      isError: false,
      data: [],
    }),
    useLinkPreviewImage: () => imageQuery.current,
  };
});

vi.mock("@/lib/chapter-branding", async () => {
  const { chapterBrandingMock, MUTED_GOLD_BRANDING } =
    await import("@/test/chapter-branding");
  return chapterBrandingMock(MUTED_GOLD_BRANDING);
});

const openMessageLink = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/chat/open-link", async () => ({
  ...(await vi.importActual<typeof import("@/lib/chat/open-link")>(
    "@/lib/chat/open-link",
  )),
  openMessageLink,
}));

import { setWebViewLoaderForTests, type WebViewProps } from "@/lib/webview";
import { stayOnPlayer } from "@/lib/chat/video-player";
import { ThreadMessageRow } from "./thread-message-row";

const VIEWER = "11111111-1111-4111-8111-111111111111";
const SENDER = "33333333-3333-4333-8333-333333333333";

const CARD = {
  url: "https://news.example/story",
  title: "Homecoming weekend schedule",
  site_name: null,
  description: "Parade at 10, the game at 3:30.",
  has_image: true,
  embed: null,
};

function linked(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    channel_id: "chan-1",
    sender_id: SENDER,
    author_name: null,
    author_avatar_path: null,
    author_external_id: null,
    content: "Schedule https://news.example/story",
    kind: "text",
    payload: null,
    reply_to_id: null,
    is_pinned: false,
    pinned_at: null,
    edited_at: null,
    is_deleted: false,
    created_at: new Date(2026, 10, 30, 18, 0).toISOString(),
    client_message_id: "client-1",
    attachment_count: 0,
    mentions: [],
    sender_blocked: false,
    _blockEvaluated: true,
    reactions: {},
    actions: [],
    _status: "confirmed",
    link_preview: CARD,
    ...overrides,
  };
}

const READY: BlockState = {
  status: "ready",
  ids: new Set(),
  unblocked: new Set(),
  cleared: new Set(),
};

function renderRow(message: ChatMessage): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <ThreadMessageRow
          row={{ message, visibility: "visible" }}
          startsRun
          startsDay={false}
          viewerId={VIEWER}
          nameFor={() => "Dana Reyes"}
          replyParent={null}
          blockState={READY}
          onVote={vi.fn()}
          onClosePoll={vi.fn()}
          onCloseCard={vi.fn()}
          onRetry={vi.fn()}
          onDiscard={vi.fn()}
          onReact={vi.fn()}
          onUnreact={vi.fn()}
          onOpenActions={vi.fn()}
          onJumpToMessage={vi.fn()}
          onUnblock={vi.fn()}
          maskedRefresh={new Map()}
          onReload={vi.fn()}
        />
      </FrappThemeProvider>,
    );
  });
  return tree;
}

const byTestId = (tree: ReactTestRenderer, id: string) =>
  tree.root.findAll((node) => node.props.testID === id);

describe("LinkPreviewCard in the thread (#4806)", () => {
  beforeEach(() => {
    imageQuery.current = {
      data: "https://storage.example/signed.jpg",
      isPending: false,
    };
  });

  it("draws the host, the title and the description under the body", () => {
    const tree = renderRow(linked());
    expect(byTestId(tree, "link-preview-card").length).toBeGreaterThan(0);
    const drawn = JSON.stringify(tree.toJSON());
    expect(drawn).toContain("news.example");
    expect(drawn).toContain("Homecoming weekend schedule");
    expect(drawn).toContain("Parade at 10");
    expect(byTestId(tree, "link-preview-image").length).toBeGreaterThan(0);
  });

  it("drops the image box once there is no image to show", () => {
    imageQuery.current = { data: null, isPending: false };
    const tree = renderRow(linked());
    expect(byTestId(tree, "link-preview-card").length).toBeGreaterThan(0);
    expect(byTestId(tree, "link-preview-image")).toHaveLength(0);
  });

  it("draws no card on a deleted row or a row without one", () => {
    expect(
      byTestId(renderRow(linked({ is_deleted: true })), "link-preview-card"),
    ).toHaveLength(0);
    expect(
      byTestId(renderRow(linked({ link_preview: null })), "link-preview-card"),
    ).toHaveLength(0);
  });
});

describe("LinkPreviewCard video links (#6410)", () => {
  const VIDEO = {
    ...CARD,
    url: "https://youtu.be/dQw4w9WgXcQ",
    title: "Chapter recap",
    embed: { provider: "youtube" as const, id: "dQw4w9WgXcQ" },
  };
  const FakeWebView = vi.fn<(props: WebViewProps) => null>(() => null);

  beforeEach(() => {
    imageQuery.current = {
      data: "https://storage.example/signed.jpg",
      isPending: false,
    };
    FakeWebView.mockClear();
    openMessageLink.mockClear();
    setWebViewLoaderForTests(() => ({ WebView: FakeWebView }));
  });

  const play = (tree: ReactTestRenderer) =>
    act(() => {
      tree.root
        .findAll((node) => node.props.testID === "link-preview-play")
        .find((node) => typeof node.props.onPress === "function")!
        .props.onPress();
    });

  it("asks the provider for nothing until the tap, then plays in the row", () => {
    const tree = renderRow(linked({ link_preview: VIDEO }));
    // Before the tap: the API's thumbnail and a play button, no WebView and
    // no address on the provider anywhere in the row.
    expect(byTestId(tree, "link-preview-play").length).toBeGreaterThan(0);
    expect(byTestId(tree, "link-preview-player")).toHaveLength(0);
    expect(FakeWebView).not.toHaveBeenCalled();
    expect(JSON.stringify(tree.toJSON())).not.toMatch(
      /youtube-nocookie|ytimg|googlevideo/,
    );

    play(tree);
    expect(byTestId(tree, "link-preview-player").length).toBeGreaterThan(0);
    const props = FakeWebView.mock.calls.at(-1)![0];
    expect(props.source).toEqual({
      uri: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0",
      headers: { Referer: "https://app.frapp.live/" },
    });
    expect(props.allowFileAccess).toBe(false);
    expect(openMessageLink).not.toHaveBeenCalled();
  });

  it("opens the link in the browser where there is no WebView", () => {
    setWebViewLoaderForTests(() => null);
    const tree = renderRow(linked({ link_preview: VIDEO }));
    play(tree);
    expect(byTestId(tree, "link-preview-player")).toHaveLength(0);
    expect(openMessageLink).toHaveBeenCalledWith(
      "https://youtu.be/dQw4w9WgXcQ",
    );
  });

  it("draws a reel the server couldn't read as Instagram and Play", () => {
    const tree = renderRow(
      linked({
        link_preview: {
          url: "https://www.instagram.com/reel/C9xYz_AbC-1/",
          title: null,
          site_name: "Instagram",
          description: null,
          has_image: false,
          embed: { provider: "instagram", id: "C9xYz_AbC-1" },
        },
      }),
    );
    const button = tree.root.find(
      (node) =>
        node.props.testID === "link-preview-play" &&
        typeof node.props.onPress === "function",
    );
    expect(button.props.accessibilityLabel).toBe("Play Instagram video");
    play(tree);
    expect(FakeWebView.mock.calls.at(-1)![0].source).toMatchObject({
      uri: "https://www.instagram.com/p/C9xYz_AbC-1/embed/",
    });
  });

  it("keeps the WebView on the player and sends anything else out", () => {
    const yt = VIDEO.embed;
    const player = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ";
    expect(stayOnPlayer({ url: `${player}?autoplay=1` }, yt)).toBe(true);
    // The player's own frames, https only.
    expect(
      stayOnPlayer({ url: "https://ads.example/frame", isTopFrame: false }, yt),
    ).toBe(true);
    expect(
      stayOnPlayer({ url: "frapp://join?token=x", isTopFrame: false }, yt),
    ).toBe(false);
    expect(openMessageLink).not.toHaveBeenCalled();

    // Another page, even on the player's origin, goes to the in-app browser.
    expect(stayOnPlayer({ url: "https://www.youtube.com/watch?v=x" }, yt)).toBe(
      false,
    );
    expect(
      stayOnPlayer(
        { url: "https://www.instagram.com/accounts/login/" },
        { provider: "instagram", id: "C9xYz_AbC-1" },
      ),
    ).toBe(false);
    expect(openMessageLink.mock.calls).toEqual([
      ["https://www.youtube.com/watch?v=x"],
      ["https://www.instagram.com/accounts/login/"],
    ]);
    // Any other scheme is dropped, never handed to the OS.
    for (const url of [
      "file:///etc/hosts",
      "intent://x#Intent;end",
      "frapp://join?token=x",
      "http://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    ]) {
      expect(stayOnPlayer({ url }, yt)).toBe(false);
    }
    expect(openMessageLink).toHaveBeenCalledTimes(2);
  });

  it("makes stayOnPlayer the WebView's only gate", () => {
    const tree = renderRow(linked({ link_preview: VIDEO }));
    play(tree);
    const props = FakeWebView.mock.calls.at(-1)![0];
    // react-native-webview hands a request off its whitelist to the OS
    // before asking the app, so the whitelist must let everything through.
    expect(props.originWhitelist).toEqual(["*"]);
    expect(
      props.onShouldStartLoadWithRequest?.({
        url: "https://www.youtube.com/watch?v=x",
        isTopFrame: true,
      }),
    ).toBe(false);
    expect(openMessageLink).toHaveBeenCalledWith(
      "https://www.youtube.com/watch?v=x",
    );
  });

  it("asks Instagram and TikTok for nothing before the tap either", () => {
    for (const card of [
      {
        url: "https://www.instagram.com/reel/C9xYz_AbC-1/",
        title: null,
        site_name: "Instagram",
        description: null,
        has_image: false,
        embed: { provider: "instagram" as const, id: "C9xYz_AbC-1" },
      },
      {
        ...CARD,
        url: "https://www.tiktok.com/@a/video/7234567890123456789",
        title: "A dance",
        embed: { provider: "tiktok" as const, id: "7234567890123456789" },
      },
    ]) {
      const drawn = JSON.stringify(
        renderRow(linked({ link_preview: card })).toJSON(),
      );
      // The posted link itself is in the row's text; nothing the client
      // would load from the provider is.
      expect(drawn).not.toMatch(/\/embed\/|player\/v1|cdninstagram|tiktokcdn/);
    }
    expect(FakeWebView).not.toHaveBeenCalled();
  });
});
