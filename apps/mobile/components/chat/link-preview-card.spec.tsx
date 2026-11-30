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

import { ThreadMessageRow } from "./thread-message-row";

const VIEWER = "11111111-1111-4111-8111-111111111111";
const SENDER = "33333333-3333-4333-8333-333333333333";

const CARD = {
  url: "https://news.example/story",
  title: "Homecoming weekend schedule",
  site_name: null,
  description: "Parade at 10, the game at 3:30.",
  has_image: true,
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
