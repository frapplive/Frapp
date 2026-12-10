/**
 * Inline video embeds in chat (#6410, `spec/behavior/chat/README.md` § Link
 * previews and embeds): which links are a YouTube, Instagram or TikTok video,
 * and the provider's official player for one.
 *
 * One home for both halves of the rule. The API reads a posted link with
 * `videoEmbedFromUrl` and stores only `{provider, id}` on the message's link
 * preview card; each client reads that back with `videoEmbedOf` and builds the
 * player's address with `videoEmbedPlayerUrl`, never from a stored URL. So a
 * card can only ever open one of three fixed players with an id that matched
 * the provider's own id shape, whatever the row holds.
 */

export type VideoEmbedProvider = "youtube" | "instagram" | "tiktok";

/** A card's `embed`: the provider and the video's id, nothing else. */
export interface VideoEmbed {
  provider: VideoEmbedProvider;
  id: string;
}

interface ProviderRule {
  /** The name the card shows when the page gave none. */
  name: string;
  /** The video id's shape; anything else is not an embed. */
  id: RegExp;
  /** Whether the player is portrait (9:16) rather than 16:9. */
  portrait: boolean;
  player: (id: string) => string;
  /** The video's thumbnail at a fixed address, where the provider has one. */
  thumbnail?: (id: string) => string;
}

const PROVIDERS: Record<VideoEmbedProvider, ProviderRule> = {
  youtube: {
    name: "YouTube",
    // YouTube's ids are 11 characters of base64url.
    id: /^[A-Za-z0-9_-]{11}$/,
    portrait: false,
    // The privacy-enhanced host, which sets no cookie until the video plays.
    player: (id) =>
      `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`,
    thumbnail: (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  },
  instagram: {
    name: "Instagram",
    // A post's shortcode; reels and posts share them.
    id: /^[A-Za-z0-9_-]{5,40}$/,
    portrait: true,
    player: (id) => `https://www.instagram.com/p/${id}/embed/`,
  },
  tiktok: {
    name: "TikTok",
    id: /^\d{8,25}$/,
    portrait: true,
    // TikTok's embed player (developers.tiktok.com, "Embed Player").
    player: (id) => `https://www.tiktok.com/player/v1/${id}?autoplay=1`,
  },
};

export const VIDEO_EMBED_PROVIDERS = Object.keys(
  PROVIDERS,
) as readonly VideoEmbedProvider[];

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
]);
const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com"]);
const TIKTOK_HOSTS = new Set(["tiktok.com", "www.tiktok.com", "m.tiktok.com"]);

function embed(provider: VideoEmbedProvider, id: string | undefined) {
  return id && PROVIDERS[provider].id.test(id) ? { provider, id } : null;
}

/**
 * The video a posted link is, or null when it isn't one of the shapes below.
 * A strict allowlist of hosts and paths, so nothing else gets a player:
 *
 * - YouTube: `youtube.com/watch?v=<id>`, `youtube.com/shorts/<id>`,
 *   `youtu.be/<id>` (and `www.` and `m.`);
 * - Instagram: `instagram.com/reel/<id>`, `/reels/<id>`, `/p/<id>`;
 * - TikTok: `tiktok.com/@<user>/video/<id>`.
 *
 * `https` only (an `http` link is read as `https`, as the preview read does).
 * A short link that only a redirect resolves (`vm.tiktok.com/…`) is not one
 * here; the API's preview sweep follows its redirects and asks again of each
 * address they reach (#6474).
 */
export function videoEmbedFromUrl(raw: string): VideoEmbed | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.port !== "" || url.username !== "" || url.password !== "") {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter((part) => part !== "");

  if (YOUTUBE_HOSTS.has(host)) {
    if (parts.length === 1 && parts[0] === "watch") {
      return embed("youtube", url.searchParams.get("v") ?? undefined);
    }
    if (parts.length === 2 && parts[0] === "shorts") {
      return embed("youtube", parts[1]);
    }
    return null;
  }
  if (host === "youtu.be") {
    return parts.length === 1 ? embed("youtube", parts[0]) : null;
  }
  if (INSTAGRAM_HOSTS.has(host)) {
    if (
      parts.length === 2 &&
      (parts[0] === "reel" || parts[0] === "reels" || parts[0] === "p")
    ) {
      return embed("instagram", parts[1]);
    }
    return null;
  }
  if (TIKTOK_HOSTS.has(host)) {
    if (
      parts.length === 3 &&
      /^@[A-Za-z0-9._]{1,64}$/.test(parts[0] ?? "") &&
      parts[1] === "video"
    ) {
      return embed("tiktok", parts[2]);
    }
    return null;
  }
  return null;
}

/**
 * A stored `embed`, read back: a known provider and an id of that provider's
 * shape, or null. Clients draw a player only from what this returns.
 */
export function videoEmbedOf(raw: unknown): VideoEmbed | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { provider, id } = raw as Record<string, unknown>;
  if (typeof provider !== "string" || typeof id !== "string") return null;
  if (!Object.prototype.hasOwnProperty.call(PROVIDERS, provider)) return null;
  return embed(provider as VideoEmbedProvider, id);
}

/** The provider's official player for the video, which plays on load. */
export function videoEmbedPlayerUrl(video: VideoEmbed): string {
  return PROVIDERS[video.provider].player(video.id);
}

/**
 * Whether an address is the video's own player page: the player's origin and
 * path, whatever its query. The phone's WebView loads nothing else at the top
 * (`stayOnPlayer`): a player's links to the rest of the provider's site (a
 * profile, "Watch on YouTube") are on the same origin, so the origin alone
 * would let the whole site, sign-in form included, into the app.
 */
export function videoEmbedIsPlayerPage(
  video: VideoEmbed,
  raw: string,
): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  const player = new URL(videoEmbedPlayerUrl(video));
  if (url.origin !== player.origin) return false;
  // Instagram's embed may add a trailing segment (`/embed/captioned/`).
  return (
    url.pathname === player.pathname ||
    url.pathname.startsWith(player.pathname.replace(/\/?$/, "/"))
  );
}

/**
 * The video's thumbnail at a fixed address, for when its page gives none, or
 * null for a provider without one (only YouTube serves one by id). The API
 * reads it through the guarded fetcher, never a client.
 */
export function videoEmbedThumbnailUrl(video: VideoEmbed): string | null {
  return PROVIDERS[video.provider].thumbnail?.(video.id) ?? null;
}

/** The provider's name, for a card whose page gave none. */
export function videoEmbedProviderName(provider: VideoEmbedProvider): string {
  return PROVIDERS[provider].name;
}

/** Whether the provider's player is portrait (9:16) rather than 16:9. */
export function videoEmbedIsPortrait(provider: VideoEmbedProvider): boolean {
  return PROVIDERS[provider].portrait;
}

/**
 * The origin every player address of the provider is on. The web app's
 * `frame-src` lists exactly these (`apps/web/lib/content-security-policy.js`),
 * and the phone's player stays on it.
 */
export function videoEmbedOrigin(provider: VideoEmbedProvider): string {
  // Any id of the right shape gives the same origin.
  return new URL(PROVIDERS[provider].player("x")).origin;
}

/**
 * A video player iframe's permissions on the web (#6410): play, full screen,
 * and the player's own links. One home for today's card and the new look's.
 */
export const VIDEO_PLAYER_ALLOW =
  "autoplay; encrypted-media; picture-in-picture; fullscreen";
/** The player iframe's sandbox: scripts and its own origin, nothing more. */
export const VIDEO_PLAYER_SANDBOX =
  "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox";
