import { describe, expect, it } from "vitest";
import { parseOpenLink } from "./open-link";

const ORIGIN = "https://app.staging.frapp.live";
const SCHEME = "frapp-desktop-staging";
const CHANNEL = "c0ffee00-0000-4000-8000-4000000000b2";

describe("parseOpenLink", () => {
  it("takes the bare link: bring the window forward, change nothing", () => {
    expect(parseOpenLink(`${SCHEME}://open`, ORIGIN, SCHEME)).toEqual({ target: null });
    expect(parseOpenLink(`${SCHEME}://open/`, ORIGIN, SCHEME)).toEqual({ target: null });
  });

  it("lands on a chat channel by its id, on this app's own origin", () => {
    expect(parseOpenLink(`${SCHEME}://open?channel=${CHANNEL}`, ORIGIN, SCHEME)).toEqual({
      target: `${ORIGIN}/chat?channel=${CHANNEL}`,
    });
  });

  it("drops a channel that isn't an id, and still opens", () => {
    for (const channel of ["../auth/callback", "https://evil.example", "x", `${CHANNEL}&next=/x`]) {
      expect(parseOpenLink(`${SCHEME}://open?channel=${encodeURIComponent(channel)}`, ORIGIN, SCHEME)).toEqual({
        target: null,
      });
    }
  });

  it("ignores every other link", () => {
    for (const link of [
      `frapp-desktop://open`,
      `${SCHEME}://auth/callback?code=abc&flow=0123456789abcdef`,
      `${SCHEME}://open/chat`,
      `${SCHEME}://user@open`,
      `${SCHEME}://open:8080`,
      `https://open`,
      "not a link",
      `${SCHEME}://open?channel=${"a".repeat(600)}`,
      42,
      null,
    ]) {
      expect(parseOpenLink(link, ORIGIN, SCHEME), String(link)).toBeNull();
    }
  });
});
