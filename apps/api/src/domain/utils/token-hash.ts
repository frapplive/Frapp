import { createHash } from 'node:crypto';

/**
 * What a stored single-purpose token is looked up by: its SHA-256, hex.
 * One home for every token kind the API keeps only a hash of (calendar feed
 * links, dev-log tokens, bid confirmations, waitlist edit tokens), so no copy
 * can drift to another encoding and stop matching the hashes already stored.
 * Keyed secrets that need a salt or a pepper (`hashInterestFormSecret`) are
 * not this.
 */
export function sha256Hex(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
