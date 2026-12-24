import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { extractInviteTokenFromQuery } from "@repo/validation";
import { fetchInvitePreview } from "@/frapp/start/invite/invite-preview";
import { JOIN_CARD_SIZE, JoinCard, joinCardModel } from "./join-card";

export const runtime = "nodejs";

/**
 * `GET /join-card?token=…`: the picture a join link previews with in
 * GroupMe or iMessage (#6562), named by `og:image` on `/join`
 * (`joinPreviewMetadata`). Outside `/join` so neither the proxy (its matcher
 * names `/join` exactly) nor the new Frapp's `/join/:path+` rewrite catches
 * it: a crawler with no session and no cookie gets the picture.
 *
 * Always a 200 with a picture: a link that doesn't work, or an API that
 * didn't answer, draws Frapp's own house, so a preview never breaks. The
 * token is the one already in the shared link, so this URL exposes nothing
 * new.
 *
 * Cached per URL, so per token: an hour at the edge for a chapter's picture,
 * five minutes for the plain one, so an API blip doesn't stick for an hour.
 */
const FONT_DIR = join(process.cwd(), "..", "..", "packages", "theme", "fonts");
const HOUSE_DIR = join(process.cwd(), "app", "join-card");

/**
 * Read by the first link to need it, and kept while this server runs. When it
 * can't be read the picture does without, and the next link tries again.
 */
function kept<T>(read: () => Promise<T>): () => Promise<T | undefined> {
  let held: Promise<T | undefined> | undefined;
  return () =>
    (held ??= read().catch(() => {
      held = undefined;
      return undefined;
    }));
}

const font = async (file: string, name: string, weight: 400 | 700) => ({
  name,
  weight,
  data: await readFile(join(FONT_DIR, file)),
  style: "normal" as const,
});

/** Without them, `next/og`'s own font draws the words. */
const figtree = kept(() =>
  Promise.all([
    font("Figtree-Regular.ttf", "Figtree", 400),
    font("Figtree-Bold.ttf", "Figtree", 700),
    font("Figtree-Letters.ttf", "Figtree Letters", 700),
  ]),
);

const street = (file: string) =>
  kept(async () => {
    const picture = await readFile(join(HOUSE_DIR, file));
    return `data:image/png;base64,${picture.toString("base64")}`;
  });
const chapterStreet = street("house-chapter.png");
const frappStreet = street("house-frapp.png");

export async function GET(request: NextRequest) {
  const token = extractInviteTokenFromQuery((key) =>
    request.nextUrl.searchParams.get(key),
  );
  const model = joinCardModel(token ? await fetchInvitePreview(token) : null);
  const [fonts, house] = await Promise.all([
    figtree(),
    model.house ? chapterStreet() : frappStreet(),
  ]);
  return new ImageResponse(<JoinCard model={model} street={house} />, {
    ...JOIN_CARD_SIZE,
    fonts,
    headers: {
      "Cache-Control": model.house
        ? // An hour at most: a link revoked, or its sharer gone, stops
          // showing the chapter's card within the hour (#6562 review).
          "public, max-age=300, s-maxage=3600"
        : "public, max-age=300, s-maxage=300",
    },
  });
}
