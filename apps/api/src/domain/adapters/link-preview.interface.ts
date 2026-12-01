export const LINK_PREVIEW_FETCHER = 'LINK_PREVIEW_FETCHER';

/** Why a read broke on the way; low-cardinality, for a report tag. */
export type LinkReadFailure =
  'timeout' | 'network' | 'server-error' | 'unexpected';

/** What a page says about itself, for a chat link preview card (#4806). */
export interface LinkPreviewPage {
  title: string;
  site_name: string | null;
  description: string | null;
  /** The page's image, absolute `https`, not yet read. */
  image_url: string | null;
}

/**
 * What one read of a posted page came to.
 *
 * - `preview`: the page's card.
 * - `none`: a definite answer that there is no card to show. The URL is
 *   refused (not public `https`, or a host that resolves to a non-public
 *   address), it redirects too often, it answers a 4xx or something other
 *   than HTML, or it has no title worth showing.
 * - `failed`: the read broke on the way, so trying again may still work.
 *
 * `finalUrl` is the address that answered once redirects were followed, so a
 * short link (`vm.tiktok.com/…`) can still be matched as a video (#6474). It
 * is there whenever a page answered with something other than a redirect, and
 * absent when the read was refused or ran past the redirect limit.
 */
export type LinkPreviewResult =
  | { outcome: 'preview'; preview: LinkPreviewPage; finalUrl: string }
  | { outcome: 'none'; finalUrl?: string }
  | { outcome: 'failed'; reason: LinkReadFailure };

/** What one read of a page's image came to; `none` and `failed` as above. */
export type LinkPreviewImageResult =
  | {
      outcome: 'image';
      bytes: Uint8Array;
      contentType: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
    }
  | { outcome: 'none' }
  | { outcome: 'failed'; reason: LinkReadFailure };

/**
 * Reads a page a member posted in chat, and its image, for the message's
 * link preview card (#4806, `spec/behavior/chat/README.md` § Link previews
 * and embeds). The API reads them so no member's client does: a member's
 * address never reaches the site.
 *
 * Every guard of the link title read applies (`ILinkTitleFetcher`), except
 * the sign-up list: any public `https` host, never a private, loopback or
 * metadata address (checked in the connection itself, on every redirect),
 * at most three redirects, one short deadline over the whole read, a cap on
 * the bytes read, and no cookies or credentials. An image is kept only when
 * its bytes are a JPEG, PNG, GIF or WebP. Called only by the background
 * preview sweep, never on a member's request.
 */
export interface ILinkPreviewFetcher {
  /** Reads the page once. Never throws. */
  fetchPreview(url: string): Promise<LinkPreviewResult>;
  /** Reads the image once. Never throws. */
  fetchImage(url: string): Promise<LinkPreviewImageResult>;
}
