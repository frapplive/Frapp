import { createHash, randomBytes } from "node:crypto";

/**
 * Proof Key for Code Exchange (RFC 7636). The verifier stays in this
 * browser's cookie and only its hash goes through GitHub and Supabase, so a
 * sign-in code is useless to anyone but the browser that started the sign-in.
 */
export function newVerifier(): string {
  return randomBytes(48).toString("base64url");
}

export function challengeFor(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export const isVerifier = (value: string) => /^[A-Za-z0-9_-]{43,128}$/.test(value);
