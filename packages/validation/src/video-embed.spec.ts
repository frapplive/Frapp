import { describe, expect, it } from "vitest";
import {
  videoEmbedFromUrl,
  videoEmbedOf,
  videoEmbedOrigin,
  videoEmbedPlayerUrl,
  VIDEO_EMBED_PROVIDERS,
} from "./video-embed";

describe("videoEmbedFromUrl (#6410)", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"],
    ["https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s", "youtube", "dQw4w9WgXcQ"],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"],
    ["http://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?si=abc", "youtube", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/shorts/aBcDeFgHiJk", "youtube", "aBcDeFgHiJk"],
    ["https://www.instagram.com/reel/C9xYz_AbC-1/", "instagram", "C9xYz_AbC-1"],
    ["https://instagram.com/reels/C9xYz_AbC-1", "instagram", "C9xYz_AbC-1"],
    ["https://www.instagram.com/p/C9xYz_AbC-1/?igsh=xyz", "instagram", "C9xYz_AbC-1"],
    [
      "https://www.tiktok.com/@some.user/video/7234567890123456789?lang=en",
      "tiktok",
      "7234567890123456789",
    ],
  ])("reads %s", (url, provider, id) => {
    expect(videoEmbedFromUrl(url)).toEqual({ provider, id });
  });

  it.each([
    "https://www.youtube.com/",
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ%22onload",
    "https://www.youtube.com/channel/UC123",
    "https://www.youtube.com/shorts/aBcDeFgHiJk/extra",
    "https://youtu.be/",
    "https://evil.example/watch?v=dQw4w9WgXcQ",
    "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
    "https://www.youtube.com:8443/watch?v=dQw4w9WgXcQ",
    "https://user:pw@www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://www.instagram.com/someone/",
    "https://www.instagram.com/stories/someone/123/",
    "https://www.tiktok.com/@user",
    "https://www.tiktok.com/@user/video/notanid",
    "https://vm.tiktok.com/ZMabc123/",
    "javascript:alert(1)",
    "ftp://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "not a url",
  ])("refuses %s", (url) => {
    expect(videoEmbedFromUrl(url)).toBeNull();
  });
});

describe("videoEmbedOf", () => {
  it("reads back a stored embed and refuses one it can't trust", () => {
    expect(videoEmbedOf({ provider: "youtube", id: "dQw4w9WgXcQ" })).toEqual({
      provider: "youtube",
      id: "dQw4w9WgXcQ",
    });
    expect(videoEmbedOf({ provider: "vimeo", id: "123" })).toBeNull();
    expect(videoEmbedOf({ provider: "youtube", id: "../../x?y=" })).toBeNull();
    expect(videoEmbedOf({ provider: "toString", id: "x" })).toBeNull();
    expect(videoEmbedOf({ provider: "tiktok" })).toBeNull();
    expect(videoEmbedOf("youtube")).toBeNull();
    expect(videoEmbedOf(null)).toBeNull();
  });
});

describe("videoEmbedPlayerUrl", () => {
  it("builds each provider's official player, on its own origin", () => {
    expect(videoEmbedPlayerUrl({ provider: "youtube", id: "dQw4w9WgXcQ" })).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0",
    );
    expect(videoEmbedPlayerUrl({ provider: "instagram", id: "C9xYz_AbC-1" })).toBe(
      "https://www.instagram.com/p/C9xYz_AbC-1/embed/",
    );
    expect(
      videoEmbedPlayerUrl({ provider: "tiktok", id: "7234567890123456789" }),
    ).toBe("https://www.tiktok.com/player/v1/7234567890123456789?autoplay=1");
    expect(VIDEO_EMBED_PROVIDERS.map(videoEmbedOrigin)).toEqual([
      "https://www.youtube-nocookie.com",
      "https://www.instagram.com",
      "https://www.tiktok.com",
    ]);
  });
});
