import { describe, expect, it } from "vitest";
import { APP_URL_ENV, resolveAppOrigin } from "./app-url";
import { VARIANTS, type Variant } from "./variant";

const PRODUCTION = VARIANTS.production.origin;
const STAGING = VARIANTS.staging.origin;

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

  it("an unpackaged run takes the other environment from the flag or the environment, as an origin", () => {
    expect(resolve([`--app-url=${STAGING}/chat?x=1`], {}, false).origin).toBe(STAGING);
    expect(resolve([], { [APP_URL_ENV]: STAGING }, false).origin).toBe(STAGING);
    expect(resolve([`--app-url=${PRODUCTION}`], {}, false, VARIANTS.staging).origin).toBe(PRODUCTION);
  });

  it("prefers the flag over the environment", () => {
    expect(resolve([`--app-url=${PRODUCTION}`], { [APP_URL_ENV]: STAGING }, false).origin).toBe(PRODUCTION);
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
    expect(resolve(["--app-url=http://localhost:3000"], {}, false).origin).toBe("http://localhost:3000");
    expect(resolve(["--app-url=http://localhost:3000"], {}, true).origin).toBe(PRODUCTION);
  });
});
