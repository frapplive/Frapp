import type { LinkPreviewPage } from '#domain/adapters/link-preview.interface';
import { publicUrl } from './link-title-guards';
import { isNotThePage, metaTags, plainLine, titleElement } from './page-title';

/**
 * What a page says about itself for a chat link preview card (#4806), read
 * from the start of its HTML: the Open Graph tags most sites set, then the
 * Twitter card's, then the page's own `<title>` and `description`.
 */

/** Longer than the card draws; it truncates, this only bounds what is stored. */
export const PREVIEW_TITLE_MAX = 200;
export const PREVIEW_SITE_NAME_MAX = 80;
export const PREVIEW_DESCRIPTION_MAX = 300;
/** How much of a raw value is cleaned at all, as `page-title.ts` bounds it. */
const RAW_MAX = 2_000;

export type PagePreview = LinkPreviewPage;

/** A value cleaned to one plain line and cut to `max` characters, or null. */
function clean(raw: string | null | undefined, max: number): string | null {
  if (!raw) return null;
  const text = plainLine(raw.slice(0, RAW_MAX));
  if (text === '') return null;
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return `${chars
    .slice(0, max - 1)
    .join('')
    .trimEnd()}…`;
}

/**
 * The card for a page, or null when it has no title worth showing (none at
 * all, or a sign-in, access-request or error page standing in for it). A
 * card without a title is not drawn: the plain link says as much.
 * `pageUrl` is where the HTML came from, after redirects, so a relative
 * image resolves against it; an image that isn't public `https` is dropped.
 */
export function pagePreviewFromHtml(
  html: string,
  pageUrl: URL,
): PagePreview | null {
  const meta = metaTags(html);
  const title = clean(
    meta.get('og:title') ?? meta.get('twitter:title') ?? titleElement(html),
    PREVIEW_TITLE_MAX,
  );
  if (title === null || isNotThePage(title)) return null;
  const rawImage =
    meta.get('og:image:secure_url') ??
    meta.get('og:image') ??
    meta.get('og:image:url') ??
    meta.get('twitter:image') ??
    meta.get('twitter:image:src') ??
    null;
  const image = rawImage
    ? publicUrl(plainLine(rawImage.slice(0, RAW_MAX)), pageUrl)
    : null;
  return {
    title,
    site_name: clean(meta.get('og:site_name'), PREVIEW_SITE_NAME_MAX),
    description: clean(
      meta.get('og:description') ??
        meta.get('twitter:description') ??
        meta.get('description'),
      PREVIEW_DESCRIPTION_MAX,
    ),
    image_url: image ? image.toString() : null,
  };
}
