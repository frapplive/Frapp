import { afterEach, describe, expect, it, vi } from "vitest";
import { STORE_LISTING_URLS } from "@repo/validation";
import { appInstallUrl } from "./app-install";

afterEach(() => vi.unstubAllEnvs());

describe("appInstallUrl", () => {
  it("uses the environment's link for the platform when one is set", () => {
    vi.stubEnv(
      "NEXT_PUBLIC_IOS_INSTALL_URL",
      " https://testflight.apple.com/join/AbCd1234 ",
    );
    vi.stubEnv(
      "NEXT_PUBLIC_ANDROID_INSTALL_URL",
      "https://play.google.com/apps/internaltest/4701234567890",
    );
    expect(appInstallUrl("ios")).toBe(
      "https://testflight.apple.com/join/AbCd1234",
    );
    expect(appInstallUrl("android")).toBe(
      "https://play.google.com/apps/internaltest/4701234567890",
    );
  });

  it.each([
    "",
    "testflight.apple.com/join/x",
    "http://x.test/a",
    // The API's boot check refuses it too (`isHttpsUrl`).
    "https:testflight.apple.com/join/x",
  ])("falls back to the store listing on %j", (value) => {
    vi.stubEnv("NEXT_PUBLIC_IOS_INSTALL_URL", value);
    vi.stubEnv("NEXT_PUBLIC_ANDROID_INSTALL_URL", value);
    expect(appInstallUrl("ios")).toBe(STORE_LISTING_URLS.ios);
    expect(appInstallUrl("android")).toBe(STORE_LISTING_URLS.android);
  });

  it("offers nothing off a phone", () => {
    expect(appInstallUrl(null)).toBeNull();
  });
});
