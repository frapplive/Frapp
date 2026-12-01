import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeRow } from "@repo/chat-core/types";
import { MessageItem } from "./message-item";
import { NOBODY_BLOCKED } from "@/tests/block-list";

// The link preview card (#4806): under the body, its site, title and
// description; its image box only while there is an image to show; gone on a
// deleted row; and the sender's Remove preview in the More menu.

const imageQuery = vi.hoisted(() => ({
  current: { data: "https://storage.example/signed.jpg", isPending: false } as {
    data: string | null | undefined;
    isPending: boolean;
  },
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useLinkPreviewImage: () => imageQuery.current,
}));

const VIEWER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const CARD = {
  url: "https://news.example/story",
  title: "Homecoming weekend schedule",
  site_name: null,
  description: "Parade at 10, the game at 3:30.",
  has_image: true,
};

function message(
  overrides: { sender_id?: string; is_deleted?: boolean; card?: unknown } = {},
) {
  return normalizeRow({
    id: "m1",
    channel_id: "chan-1",
    sender_id: overrides.sender_id ?? OTHER,
    content: "Schedule https://news.example/story",
    kind: "text",
    created_at: new Date(2026, 10, 30, 18, 0).toISOString(),
    is_deleted: overrides.is_deleted ?? false,
    sender_blocked: false,
    link_preview: "card" in overrides ? overrides.card : CARD,
  });
}

function renderRow(
  msg: ReturnType<typeof message>,
  onRemoveLinkPreview = vi.fn(),
) {
  render(
    <div role="list">
      <MessageItem
        blockState={NOBODY_BLOCKED}
        message={msg}
        viewerId={VIEWER}
        showHeader
        nameFor={() => "Dana Reyes"}
        onReact={vi.fn()}
        onUnreact={vi.fn()}
        onRemoveLinkPreview={onRemoveLinkPreview}
        onForward={vi.fn()}
        isTapRevealed={false}
        onToggleTapReveal={vi.fn()}
      />
    </div>,
  );
  return document.querySelector<HTMLElement>("[data-slot=link-preview-card]");
}

describe("MessageItem link preview card (#4806)", () => {
  beforeEach(() => {
    imageQuery.current = {
      data: "https://storage.example/signed.jpg",
      isPending: false,
    };
  });

  it("draws the host, the title as the link, the description and the image", () => {
    const card = renderRow(message())!;
    expect(card).not.toBeNull();
    const scope = within(card);
    expect(scope.getByText("news.example")).toBeInTheDocument();
    expect(
      scope.getByRole("link", { name: "Homecoming weekend schedule" }),
    ).toHaveAttribute("href", "https://news.example/story");
    expect(scope.getByText(/Parade at 10/)).toBeInTheDocument();
    expect(card.querySelector("img")).toHaveAttribute(
      "src",
      "https://storage.example/signed.jpg",
    );
  });

  it("holds the image box while the URL loads, and drops it when there is none", () => {
    imageQuery.current = { data: undefined, isPending: true };
    let card = renderRow(message())!;
    expect(card.querySelector("[data-slot=link-preview-image]")).not.toBeNull();
    document.body.innerHTML = "";

    imageQuery.current = { data: null, isPending: false };
    card = renderRow(message())!;
    expect(card.querySelector("[data-slot=link-preview-image]")).toBeNull();
  });

  it("draws no card on a deleted row or a row without one", () => {
    expect(renderRow(message({ is_deleted: true }))).toBeNull();
    document.body.innerHTML = "";
    expect(renderRow(message({ card: null }))).toBeNull();
  });

  it("offers Remove preview to the sender only, and calls back with the message", async () => {
    const onRemove = vi.fn();
    renderRow(message({ sender_id: VIEWER }), onRemove);
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Remove preview" }),
    );
    expect(onRemove).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m1" }),
    );
  });

  it("does not offer Remove preview on someone else's message", async () => {
    renderRow(message());
    await userEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(
      screen.queryByRole("menuitem", { name: "Remove preview" }),
    ).not.toBeInTheDocument();
  });
});

describe("MessageItem video card (#6410)", () => {
  const REEL = {
    url: "https://www.instagram.com/reel/C9xYz_AbC-1/",
    title: null,
    site_name: "Instagram",
    description: null,
    has_image: false,
    embed: { provider: "instagram", id: "C9xYz_AbC-1" },
  };
  const VIDEO = {
    ...CARD,
    url: "https://youtu.be/dQw4w9WgXcQ",
    title: "Chapter recap",
    embed: { provider: "youtube", id: "dQw4w9WgXcQ" },
  };

  beforeEach(() => {
    imageQuery.current = {
      data: "https://storage.example/signed.jpg",
      isPending: false,
    };
  });

  it("asks the provider for nothing until Play, then plays in the row", async () => {
    const card = renderRow(message({ card: VIDEO }))!;
    // Before the click: the API's thumbnail and a button, no iframe and no
    // address on the provider anywhere in the row.
    expect(card.querySelector("iframe")).toBeNull();
    expect(card.innerHTML).not.toMatch(/youtube-nocookie|ytimg|googlevideo/);
    const thumb = card.querySelector("[data-slot=link-preview-play] img");
    expect(thumb?.getAttribute("src")).toBe("https://storage.example/signed.jpg");

    await userEvent.click(
      within(card).getByRole("button", { name: "Play Chapter recap" }),
    );
    const frame = card.querySelector("iframe");
    expect(frame?.getAttribute("src")).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0",
    );
    expect(frame?.getAttribute("sandbox")).not.toMatch(/allow-top-navigation/);
    expect(card.querySelector("[data-slot=link-preview-play]")).toBeNull();
  });

  it("draws a reel the server couldn't read as Instagram and Play", async () => {
    const card = renderRow(message({ card: REEL }))!;
    expect(within(card).getByText("Instagram")).toBeTruthy();
    expect(within(card).queryByRole("link")).toBeNull();
    expect(card.querySelector("iframe")).toBeNull();

    await userEvent.click(
      within(card).getByRole("button", { name: "Play Instagram video" }),
    );
    expect(card.querySelector("iframe")?.getAttribute("src")).toBe(
      "https://www.instagram.com/p/C9xYz_AbC-1/embed/",
    );
  });

  it("asks Instagram and TikTok for nothing before the click either", () => {
    for (const card of [
      REEL,
      {
        ...CARD,
        url: "https://www.tiktok.com/@a/video/7234567890123456789",
        title: "A dance",
        embed: { provider: "tiktok", id: "7234567890123456789" },
      },
    ]) {
      const row = renderRow(message({ card }))!;
      expect(row.querySelector("iframe")).toBeNull();
      // The posted link is the row's text; nothing the browser would load
      // from the provider is in it.
      expect(row.innerHTML).not.toMatch(
        /\/embed\/|player\/v1|cdninstagram|tiktokcdn/,
      );
      cleanup();
    }
  });

  it("never builds a player from an embed it can't trust", () => {
    const card = renderRow(
      message({
        card: { ...VIDEO, embed: { provider: "youtube", id: "x\"><script>" } },
      }),
    )!;
    expect(card.querySelector("[data-slot=link-preview-play]")).toBeNull();
  });

  it("draws no card for an untitled one whose embed it can't trust", () => {
    expect(
      renderRow(
        message({ card: { ...REEL, embed: { provider: "evil", id: "abcde" } } }),
      ),
    ).toBeNull();
  });
});
