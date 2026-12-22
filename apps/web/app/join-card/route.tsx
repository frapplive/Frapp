import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { extractInviteTokenFromQuery } from "@repo/validation";
import { fetchInvitePreview } from "@/frapp/onboarding/join/invite-preview";
import { JOIN_CARD_SIZE, JoinCard, joinCardModel } from "./join-card";

export const runtime = "nodejs";

/**
 * `GET /join-card?token=…`: the picture a join link previews with in
 * GroupMe or iMessage (Cutover 4.4, #6562), named by `og:image` on `/join`
 * (`joinPreviewMetadata`). Outside `/join` so neither the proxy (its matcher
 * names `/join` exactly) nor the new Frapp's `/join/:path+` rewrite catches
 * it: a crawler with no session and no cookie gets the picture.
 *
 * Always a 200 with a picture: a link that doesn't work, or an API that
 * didn't answer, draws an empty house, so a preview never breaks. The
 * token is the one already in the shared link, so this URL exposes nothing
 * new.
 *
 * Cached per URL, so per token: a day at the edge for a chapter's picture,
 * five minutes for the plain one, so an API blip doesn't stick for a day.
 */
const FONT_DIR = join(process.cwd(), "..", "..", "packages", "theme", "fonts");

async function figtree() {
  try {
    const [regular, bold] = await Promise.all([
      readFile(join(FONT_DIR, "Figtree-Regular.ttf")),
      readFile(join(FONT_DIR, "Figtree-Bold.ttf")),
    ]);
    return [
      {
        name: "Figtree",
        data: regular,
        weight: 400 as const,
        style: "normal" as const,
      },
      {
        name: "Figtree",
        data: bold,
        weight: 700 as const,
        style: "normal" as const,
      },
    ];
  } catch {
    // `next/og`'s own font draws the card instead.
    return undefined;
  }
}

export async function GET(request: NextRequest) {
  const token = extractInviteTokenFromQuery((key) =>
    request.nextUrl.searchParams.get(key),
  );
  const [preview, fonts] = await Promise.all([
    token ? fetchInvitePreview(token) : Promise.resolve(null),
    figtree(),
  ]);
  const model = joinCardModel(preview);
  return new ImageResponse(<JoinCard model={model} />, {
    ...JOIN_CARD_SIZE,
    fonts,
    headers: {
      "Cache-Control": model.plain
        ? "public, max-age=300, s-maxage=300"
        : // An hour at most: a link revoked, or its sharer gone, stops
          // showing the chapter's card within the hour (#6562 review).
          "public, max-age=300, s-maxage=3600",
    },
  });
}
