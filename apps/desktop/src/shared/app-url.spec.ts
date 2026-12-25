import { describe, expect, it } from "vitest";
import { APP_URL_ENV, launchUrl, resolveAppOrigin, retryUrl } from "./app-url";
import { APP } from "./identity";

const LOCAL = "http://localhost:3000";

const resolve = (argv: string[], env: Record<string, string> = {}, isPackaged = true) =>
  resolveAppOrigin({ argv, env, isPackaged });

describe("resolveAppOrigin", () => {
  it("opens Frapp when nothing asks otherwise", () => {
    expect(resolve([])).toEqual({ origin: APP.origin, rejected: null });
  });

  it("reads the flag or the environment variable, as an origin", () => {
    expect(resolve([`--app-url=${LOCAL}/chat?x=1`], {}, false).origin).toBe(LOCAL);
    expect(resolve([], { [APP_URL_ENV]: LOCAL }, false).origin).toBe(LOCAL);
  });

  it("prefers the flag over the environment", () => {
    expect(resolve([`--app-url=${APP.origin}`], { [APP_URL_ENV]: LOCAL }, false).origin).toBe(APP.origin);
  });

  // A shortcut someone was sent must not move a member's app to another site.
  it("refuses any other site and falls back to Frapp", () => {
    for (const url of [
      "https://evil.example",
      "https://app.frapp.live.evil.example",
      "https://beta.app.frapp.live",
      "http://app.frapp.live",
      "file:///etc/passwd",
      "not a url",
    ]) {
      expect(resolve([`--app-url=${url}`], {}, false)).toEqual({ origin: APP.origin, rejected: url });
      expect(resolve([], { [APP_URL_ENV]: url })).toEqual({ origin: APP.origin, rejected: url });
    }
  });

  it("accepts the local web dev server only when unpackaged", () => {
    expect(resolve([`--app-url=${LOCAL}`], {}, false).origin).toBe(LOCAL);
    expect(resolve([`--app-url=${LOCAL}`], {}, true)).toEqual({ origin: APP.origin, rejected: LOCAL });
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
    expect(retryUrl("https://www.frapp.live/chat", ORIGIN, OFFLINE)).toBe(`${ORIGIN}/chat`);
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
