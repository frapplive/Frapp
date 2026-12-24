import { describe, expect, it } from "vitest";
import { APP_LINK_PATHS, CHECK_IN_LINK_PATH, checkInLinkUrl } from "./index";

const EVENT = "11111111-1111-4111-8111-111111111111";
const TOKEN = "abc_DEF-123";

describe("checkInLinkUrl", () => {
  it("builds the link the host screen draws, on the configured origin", () => {
    expect(checkInLinkUrl("https://app.frapp.live/", EVENT, TOKEN)).toBe(
      `https://app.frapp.live/check-in?event=${EVENT}&t=${TOKEN}`,
    );
  });

  it("encodes both values, so a new token format can't break the link", () => {
    const url = new URL(
      checkInLinkUrl("https://app.staging.frapp.live", EVENT, "a&b=c"),
    );
    expect(url.pathname).toBe(CHECK_IN_LINK_PATH);
    expect(url.searchParams.get("event")).toBe(EVENT);
    expect(url.searchParams.get("t")).toBe("a&b=c");
  });

  it("is a path the app claims as a universal link and App Link", () => {
    expect(APP_LINK_PATHS).toContain(CHECK_IN_LINK_PATH);
  });
});
