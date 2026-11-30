import { isDecodableThumbhash } from '@repo/validation';

/**
 * The display metadata a client claims for a photo it uploaded, and what the
 * API keeps of it: chat's attachments (#3879) and Photos' album uploads
 * (#6263) apply the same rules.
 */

/**
 * A ThumbHash as base64: at most 25 bytes, so 36 characters. The columns
 * allow 64; this is the tighter shape.
 */
const THUMBHASH_BASE64 = /^[A-Za-z0-9+/]{4,36}={0,2}$/;

/**
 * Upper bound on a claimed photo edge, in pixels. Display metadata only, but a
 * reader sizes a box from it, so an absurd value is refused rather than drawn.
 */
export const MAX_PHOTO_EDGE = 20_000;

/**
 * The thumbhash to keep, or `null`. The pattern bounds the length;
 * `isDecodableThumbhash` checks the header's own sizes are all there, because
 * a short hash (`AAAA` passes the pattern) crashes expo-image's iOS decoder,
 * and every reader is handed it (#3879).
 */
export function keptThumbhash(value: unknown): string | null {
  return typeof value === 'string' &&
    THUMBHASH_BASE64.test(value) &&
    isDecodableThumbhash(value)
    ? value
    : null;
}

/** A claimed edge in pixels to keep, or `null`. */
export function keptPhotoEdge(value: unknown): number | null {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= MAX_PHOTO_EDGE
    ? value
    : null;
}
