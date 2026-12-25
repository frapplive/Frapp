/** @vitest-environment jsdom */
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { withRepeat } from "react-native-reanimated";

type Stored = {
  background: string;
  source: string;
  photo_url: string | null;
  paint: string;
};

const state = vi.hoisted(() => ({
  data: undefined as Stored | undefined,
  chapter: undefined as Record<string, unknown> | undefined,
  reduceMotion: false,
  asked: [] as (string | null)[],
  /** The chapter default's read, as its `select` hands it on. */
  chapterDefault: null as Record<string, unknown> | null,
}));

// The reads `useConversationBackground` and the Letters paint make
// (`@repo/hooks/conversation-background`).
vi.mock("@repo/hooks/use-chat-background", () => ({
  useChatBackground: (channelId: string | null) => {
    state.asked.push(channelId);
    return { data: state.data };
  },
  // The chapter default as `select` hands it on, read only while needed.
  useChapterChatBackgroundWhile: (needed: boolean) => ({
    data: needed ? (state.chapterDefault ?? undefined) : undefined,
  }),
}));
vi.mock("@repo/hooks/use-chapters", () => ({
  useCurrentChapter: () => ({ data: state.chapter }),
}));
vi.mock("@/frapp/ui/provider", () => ({
  useUi: () => ({ reduceMotion: state.reduceMotion }),
}));

import {
  CHAT_BACKGROUND_PHOTO_BLUR_PX,
  CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA,
} from "@repo/chat-core/chat-backgrounds";
import { color } from "@repo/theme/phone";
import {
  useConversationBackground,
  type BackgroundChannel,
} from "@repo/hooks/conversation-background";
import { ChatBackground } from "./chat-background";

function Behind({ channel }: { channel: BackgroundChannel }) {
  return <ChatBackground background={useConversationBackground(channel)} />;
}

function draw(
  data: Stored | undefined,
  channel: BackgroundChannel = { id: "ch-1", type: "PUBLIC" },
): ReactTestRenderer {
  state.data = data;
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<Behind channel={channel} />);
  });
  return tree;
}

const stored = (paint: string, over: Partial<Stored> = {}): Stored => ({
  background: paint,
  source: "chapter",
  photo_url: null,
  paint,
  ...over,
});

const byId = (tree: ReactTestRenderer, id: string) =>
  tree.root.findAll(
    (node) => typeof node.type === "string" && node.props.testID === id,
  );

const flat = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

/**
 * The phone's new chat keeps today's backgrounds behind its messages
 * (#6851; Paul's pick of 2026-12-03 on #6450).
 */
describe("ChatBackground in the new chat", () => {
  beforeEach(() => {
    state.chapter = { name: "Alpha Beta", branding: {} };
    state.reduceMotion = false;
    state.asked = [];
    state.chapterDefault = null;
    vi.mocked(withRepeat).mockClear();
  });

  it("draws nothing for plain, so the screen's own ground shows", () => {
    expect(draw(stored("plain")).toJSON()).toBeNull();
  });

  /**
   * The channel's read comes with its messages, so the skeleton used to sit
   * on plain until the chapter's pick arrived with them (#8028).
   */
  describe("before the channel's read answers", () => {
    it("draws the chapter's default for a channel that follows it", () => {
      state.chapterDefault = { paint: "letters", photo_url: null };
      const tree = draw(undefined);
      expect(byId(tree, "chat-background-letters")).toHaveLength(1);
      expect(state.asked).toContain("ch-1");
    });

    it("draws the channel's own pick from its list row", () => {
      state.chapterDefault = { paint: "letters", photo_url: null };
      const tree = draw(undefined, {
        id: "ch-1",
        type: "PUBLIC",
        background: "midnight",
      });
      expect(byId(tree, "chat-background-midnight")).toHaveLength(1);
      expect(byId(tree, "chat-background-letters")).toHaveLength(0);
    });

    it("waits for an own photo's address, and draws a direct conversation plain", () => {
      state.chapterDefault = { paint: "letters", photo_url: null };
      expect(
        draw(undefined, {
          id: "ch-1",
          type: "PUBLIC",
          background: "photo",
        }).toJSON(),
      ).toBeNull();
      expect(draw(undefined, { id: "dm-1", type: "DM" }).toJSON()).toBeNull();
    });

    it("draws nothing while the chapter's default isn't known either", () => {
      expect(draw(undefined).toJSON()).toBeNull();
    });

    it("gives way to the channel's read once it lands", () => {
      state.chapterDefault = { paint: "letters", photo_url: null };
      const tree = draw(stored("game-day", { source: "channel" }));
      expect(byId(tree, "chat-background-game-day")).toHaveLength(1);
      expect(byId(tree, "chat-background-letters")).toHaveLength(0);
    });
  });

  it("draws plain for a key this build doesn't know", () => {
    expect(draw(stored("aurora")).toJSON()).toBeNull();
    expect(draw(stored("toString")).toJSON()).toBeNull();
  });

  it("draws the paint the read resolved to: a channel's own over the chapter's", () => {
    // `useChatBackground` settles the order (the channel's, else the
    // chapter's); the conversation draws its answer, whatever the source.
    const tree = draw(stored("midnight", { source: "channel" }));
    expect(byId(tree, "chat-background-midnight")).toHaveLength(1);
    expect(tree.root.findAllByType("LinearGradient" as never)).toHaveLength(1);
  });

  it("draws chapter Holiday as Hanukkah on its dates, with the same snow", () => {
    const holiday = draw(stored("holiday"));
    expect(byId(holiday, "chat-background-holiday")).toHaveLength(1);
    expect(byId(holiday, "chat-background-snowfall")).toHaveLength(1);

    const hanukkah = draw({ ...stored("holiday"), paint: "hanukkah" });
    expect(byId(hanukkah, "chat-background-hanukkah")).toHaveLength(1);
    expect(byId(hanukkah, "chat-background-holiday")).toHaveLength(0);
    expect(byId(hanukkah, "chat-background-snowfall")).toHaveLength(1);
  });

  it("lets the snow fall, and holds it still under reduced motion", () => {
    draw(stored("holiday"));
    expect(withRepeat).toHaveBeenCalledTimes(1);

    vi.mocked(withRepeat).mockClear();
    state.reduceMotion = true;
    const still = draw(stored("holiday"));
    expect(byId(still, "chat-background-snowfall")).toHaveLength(1);
    expect(withRepeat).not.toHaveBeenCalled();
  });

  it("draws a photo blurred, under a scrim of this look's ground", () => {
    const tree = draw(
      stored("photo", { photo_url: "https://example.test/house.jpg" }),
    );
    const [photo] = byId(tree, "chat-background-photo");
    const image = photo!.findByType("ExpoImage" as never);
    expect(image.props.source).toEqual({
      uri: "https://example.test/house.jpg",
    });
    expect(image.props.blurRadius).toBe(CHAT_BACKGROUND_PHOTO_BLUR_PX);
    const scrim = flat(byId(tree, "chat-background-scrim")[0]!.props.style);
    expect(scrim.backgroundColor).toBe(color.ground);
    expect(scrim.opacity).toBe(CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA);
  });

  it("draws plain for a photo with no address", () => {
    expect(draw(stored("photo")).toJSON()).toBeNull();
  });

  it("takes no touches, whatever it draws", () => {
    for (const data of [
      stored("gold-glow"),
      stored("holiday"),
      stored("photo", { photo_url: "https://example.test/house.jpg" }),
    ]) {
      const tree = draw(data);
      const outer = tree.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          typeof node.props.testID === "string" &&
          /^chat-background-(gold-glow|holiday|photo|snowfall)$/.test(
            node.props.testID,
          ),
      );
      expect(outer.length).toBeGreaterThan(0);
      for (const node of outer) expect(node.props.pointerEvents).toBe("none");
    }
  });

  describe("Letters", () => {
    const written = (tree: ReactTestRenderer) =>
      tree.root
        .findAllByType("SvgText" as never)
        .map((node) => node.props.children);

    it("writes the chapter's short name", () => {
      state.chapter = {
        name: "Alpha Beta",
        branding: { short_name: "AB House", greek_letters: "ΑΒ" },
      };
      expect(written(draw(stored("letters")))).toEqual([
        "AB House",
        "AB House",
      ]);
    });

    it("writes its Greek letters when it has no short name", () => {
      state.chapter = { name: "Alpha Beta", branding: { greek_letters: "ΑΒ" } };
      expect(written(draw(stored("letters")))).toEqual(["ΑΒ", "ΑΒ"]);
    });

    it("writes initials for an organization that never shows its letters", () => {
      state.chapter = {
        name: "Phi Gamma Delta Tau Nu",
        branding: { greek_letters: "ΦΓΔ", show_greek_letters: true },
      };
      expect(written(draw(stored("letters")))).toEqual(["PG", "PG"]);
    });

    it("writes nothing before the chapter loads", () => {
      state.chapter = undefined;
      const tree = draw(stored("letters"));
      expect(byId(tree, "chat-background-letters")).toHaveLength(1);
      expect(written(tree)).toEqual([]);
    });
  });
});
