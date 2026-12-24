import type { Metadata } from "next";
import { userAgentFromString } from "next/server";
import type { components } from "@repo/api-sdk/types";
import { normalizeHex } from "@repo/color";
import { extractInviteTokenFromQuery, START_WORDS } from "@repo/validation";
import { frappApiBaseUrl } from "../../api-base";

/**
 * A join link's preview (#6562): what GroupMe or iMessage shows when someone
 * shares their copy of the chapter link, read on the server from the public
 * `POST /v1/invites/details`.
 *
 * It keeps only what the picture and its two lines need: the chapter's name,
 * its letters and colour, how many are in it, and the sharer's first name.
 * Never a member's full name or face.
 */
export type InvitePreview = {
  chapterName: string;
  /** The letters the chapter goes by, or null when it has set none. */
  letters: string | null;
  /** "Casey", or null when nobody shared the link or they left. */
  sharer: string | null;
  /** The chapter's colour as `#rrggbb`, or null when it has none. */
  accent: string | null;
  /** How many are in it. */
  members: number;
  /** Whether the link can still be joined with. */
  live: boolean;
};

type InviteDetails = components["schemas"]["InviteDetailsResponseDto"];

/** How long a preview waits for the API before drawing the plain card. */
export const INVITE_PREVIEW_TIMEOUT_MS = 2500;

/**
 * The preview for a token, or null when there is none to draw: an unknown
 * token, the API down or slow, or an answer that isn't a card. Never throws,
 * so a preview never breaks the page or the picture.
 */
export async function fetchInvitePreview(
  token: string,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<InvitePreview | null> {
  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(
      `${frappApiBaseUrl()}/v1/invites/details`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ token }),
        cache: "no-store",
        signal: AbortSignal.timeout(
          options.timeoutMs ?? INVITE_PREVIEW_TIMEOUT_MS,
        ),
      },
    );
    if (!response.ok) return null;
    return previewFrom((await response.json()) as InviteDetails);
  } catch {
    return null;
  }
}

/** The card's facts, cut down to the preview's. */
export function previewFrom(
  details: InviteDetails | null | undefined,
): InvitePreview | null {
  const chapterName = details?.chapter_name?.trim();
  if (!details || !chapterName) return null;
  return {
    chapterName,
    letters: details.mark_text?.trim() || null,
    sharer: details.sharer?.first_name?.trim() || null,
    accent: accentHex(details.accent_color),
    members: details.member_count,
    live: details.state === "live",
  };
}

/** A colour the picture can paint, or null for anything that isn't one. */
function accentHex(raw: string | null | undefined): string | null {
  return raw ? normalizeHex(raw).toLowerCase() || null : null;
}

/**
 * The preview's two lines, as the invite's own page says them. A link that
 * doesn't work, or one the API couldn't read, names no chapter.
 */
export function previewWords(preview: InvitePreview | null): {
  title: string;
  line: string;
} {
  if (!preview?.live)
    return { title: START_WORDS.invitedToFrapp, line: START_WORDS.site };
  const { chapterName, sharer, members } = preview;
  return {
    title: sharer
      ? START_WORDS.invited(sharer, chapterName)
      : START_WORDS.invitedBy(chapterName),
    line: START_WORDS.inside(members),
  };
}

/** The picture's route (`app/join-card/route.tsx`). */
export const JOIN_CARD_PATH = "/join-card";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Whether a request is a link previewer's (GroupMe, iMessage, Slack, the
 * Facebook and X fetchers), by its user agent, as Next itself decides which
 * requests get their metadata before the page streams.
 */
export function isLinkPreviewer(requestHeaders: Headers): boolean {
  return userAgentFromString(requestHeaders.get("user-agent") ?? undefined)
    .isBot;
}

/**
 * The join page's metadata: with an invite in the URL, the preview's title,
 * line and picture; without one, `base` alone.
 *
 * The picture's URL carries the same token as the page's own URL, which is
 * in the chat already, so it exposes nothing the link didn't.
 *
 * Absolute, from the request's own host: `metadataBase` isn't set, and its
 * fallback on a preview deployment is the deployment's own URL, which
 * Vercel's protection keeps a crawler out of.
 */
export async function joinPreviewMetadata(
  searchParams: SearchParams,
  origin: () => Promise<string | null>,
  base: Metadata = {},
  options: { fetchPreview?: boolean } = {},
): Promise<Metadata> {
  const query = await searchParams;
  const token = extractInviteTokenFromQuery((key) => {
    const value = query[key];
    return Array.isArray(value) ? value[0] : value;
  });
  if (!token) return base;
  // Only a link previewer reads these tags, and the API counts the
  // invite-details read per caller address, which from here is the web
  // server's: so a person opening the link costs it nothing (the page's own
  // client reads the card from their address), and only a previewer's visit
  // asks the API (#6562 review).
  const [preview, host] = await Promise.all([
    options.fetchPreview === false ? null : fetchInvitePreview(token),
    origin(),
  ]);
  const { title, line: description } = previewWords(preview);
  const path = `${JOIN_CARD_PATH}?token=${encodeURIComponent(token)}`;
  const image = {
    url: host ? `${host}${path}` : path,
    width: 1200,
    height: 630,
    alt: title,
  };
  return {
    ...base,
    openGraph: {
      title,
      description,
      images: [image],
      type: "website",
      siteName: "Frapp",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

/** The request's origin, from the headers the platform forwards. */
export function originFromHeaders(headers: {
  get(name: string): string | null;
}): string | null {
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  if (!host) return null;
  const proto =
    headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  return `${proto}://${host.split(",")[0]!.trim()}`;
}
