import { describe, expect, it } from "vitest";
import { APP_URL_ENV, launchUrl, resolveAppOrigin, retryUrl } from "./app-url";
import { VARIANTS, type Variant } from "./variant";

const PRODUCTION = VARIANTS.production.origin;
const STAGING = VARIANTS.staging.origin;
const LOCAL = "http://localhost:3000";

const resolve = (
  argv: string[],
  env: Record<string, string> = {},
  isPackaged = true,
  variant: Variant = VARIANTS.production,
) => resolveAppOrigin({ variant, argv, env, isPackaged });

describe("resolveAppOrigin", () => {
  it("opens the build's own environment when nothing asks otherwise", () => {
    expect(resolve([])).toEqual({ origin: PRODUCTION, rejected: null });
    expect(resolve([], {}, true, VARIANTS.staging)).toEqual({ origin: STAGING, rejected: null });
  });

  it("reads the flag or the environment variable, as an origin", () => {
    expect(resolve([`--app-url=${LOCAL}/chat?x=1`], {}, false).origin).toBe(LOCAL);
    expect(resolve([], { [APP_URL_ENV]: LOCAL }, false).origin).toBe(LOCAL);
    expect(resolve([`--app-url=${STAGING}/chat`], {}, false, VARIANTS.staging).origin).toBe(STAGING);
  });

  it("prefers the flag over the environment", () => {
    expect(resolve([`--app-url=${PRODUCTION}`], { [APP_URL_ENV]: LOCAL }, false).origin).toBe(PRODUCTION);
  });

  // Each origin's web app hands a browser sign-in back on its own app's
  // scheme, so a shell on its twin's origin could never finish one.
  it("never opens the other environment, even unpackaged", () => {
    expect(resolve([`--app-url=${STAGING}`], {}, false)).toEqual({ origin: PRODUCTION, rejected: STAGING });
    expect(resolve([], { [APP_URL_ENV]: PRODUCTION }, false, VARIANTS.staging)).toEqual({
      origin: STAGING,
      rejected: PRODUCTION,
    });
  });

  // A sign-in started in one app must never come back to the other, and a
  // shortcut someone was sent must not move a member's app to another site.
  it("an installed app opens only its own environment", () => {
    expect(resolve([`--app-url=${STAGING}`])).toEqual({ origin: PRODUCTION, rejected: STAGING });
    expect(resolve([`--app-url=${PRODUCTION}`], {}, true, VARIANTS.staging)).toEqual({
      origin: STAGING,
      rejected: PRODUCTION,
    });
    expect(resolve([], { [APP_URL_ENV]: PRODUCTION }, true, VARIANTS.staging).origin).toBe(STAGING);
  });

  it("refuses any other site and falls back to the build's own", () => {
    for (const url of [
      "https://evil.example",
      "https://app.frapp.live.evil.example",
      "http://app.frapp.live",
      "file:///etc/passwd",
      "not a url",
    ]) {
      expect(resolve([`--app-url=${url}`], {}, false)).toEqual({ origin: PRODUCTION, rejected: url });
      expect(resolve([`--app-url=${url}`], {}, false, VARIANTS.staging)).toEqual({ origin: STAGING, rejected: url });
    }
  });

  it("accepts the local web dev server only when unpackaged", () => {
    expect(resolve([`--app-url=${LOCAL}`], {}, false).origin).toBe(LOCAL);
    expect(resolve([`--app-url=${LOCAL}`], {}, false, VARIANTS.staging).origin).toBe(LOCAL);
    expect(resolve([`--app-url=${LOCAL}`], {}, true).origin).toBe(PRODUCTION);
  });
});

describe("launchUrl", () => {
  it("opens chat, not the redirect at / (#7463)", () => {
    expect(launchUrl("https://app.frapp.live")).toBe("https://app.frapp.live/chat");
    expect(launchUrl("http://localhost:3000")).toBe("http://localhost:3000/chat");
  });
});

describe("retryUrl", () => {
  const ORIGIN = "https://app.frapp.live";

  const OFFLINE = -106; // INTERNET_DISCONNECTED

  it("retries the web app's address that failed for want of a connection", () => {
    expect(retryUrl(`${ORIGIN}/chat?channel=c1`, ORIGIN, OFFLINE)).toBe(`${ORIGIN}/chat?channel=c1`);
    expect(retryUrl(`${ORIGIN}/events`, ORIGIN, -105)).toBe(`${ORIGIN}/events`);
  });

  it("opens chat when what failed was somewhere else, or nothing it can parse", () => {
    expect(retryUrl("https://example.com/page", ORIGIN, OFFLINE)).toBe(`${ORIGIN}/chat`);
    expect(retryUrl("https://app.staging.frapp.live/chat", ORIGIN, OFFLINE)).toBe(`${ORIGIN}/chat`);
    expect(retryUrl("not a url", ORIGIN, OFFLINE)).toBe(`${ORIGIN}/chat`);
  });

  it("opens chat when the page itself failed, so the member isn't kept on the offline page", () => {
    // ERR_TOO_MANY_REDIRECTS would fail the same address again.
    expect(retryUrl(`${ORIGIN}/events`, ORIGIN, -310)).toBe(`${ORIGIN}/chat`);
  });

  it("never retries a sign-in hand-off, whose one-time code may be spent", () => {
    expect(retryUrl(`${ORIGIN}/auth/callback?code=abc`, ORIGIN, OFFLINE)).toBe(`${ORIGIN}/chat`);
  });
});
