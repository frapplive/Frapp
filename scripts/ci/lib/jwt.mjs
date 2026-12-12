// A JWT's claims, unverified: for reading what the access-token hook wrote
// into a token this job asked for, never for trusting a token. Null for
// anything that isn't a JWT with a JSON payload.
//
// Used by staging-conformance.mjs and deploy-walk.mjs.
export function decodeJwtPayload(token) {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}
