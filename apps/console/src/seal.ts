/**
 * Sealing a secret the console keeps in its database (start tokens in
 * starts.ts, provider keys in connections.ts): AES-256-GCM, with a key made
 * from a secret the machine holds and the database never does, and bound to
 * the row it belongs to, so a sealed value moved to another row does not open.
 */

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/** A 32-byte key from the machine's secret, one per use (`info`): a different secret or use makes a different key. */
export function deriveKey(secret: string, info: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, "frapp-console", info, 32));
}

/** `text` sealed for the row `bound` names: the nonce, the tag, then the sealed bytes. */
export function seal(key: Buffer, bound: string, text: string): Buffer {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(bound));
  const sealed = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), sealed]);
}

/** The text sealed for `bound`, or null when it was sealed with another key or for another row. */
export function unseal(key: Buffer, bound: string, sealed: Buffer): string | null {
  if (sealed.length < 29) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, 12));
    decipher.setAAD(Buffer.from(bound));
    decipher.setAuthTag(sealed.subarray(12, 28));
    return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
