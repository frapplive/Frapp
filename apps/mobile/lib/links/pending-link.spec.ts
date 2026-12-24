import { afterEach, describe, expect, it } from "vitest";
import {
  PENDING_LINK_MS,
  clearPendingLink,
  peekPendingLink,
  rememberPendingLink,
  screenAddress,
} from "./pending-link";

const EVENT = "/event?id=event-1";

describe("a link kept across the sign-in (#4767, #6050)", () => {
  afterEach(() => {
    clearPendingLink();
  });

  it("keeps a link opened while signed out until it is opened", () => {
    rememberPendingLink(EVENT, 1_000);

    // Peeking leaves it in place: a gate may render more than once.
    expect(peekPendingLink(2_000)).toBe(EVENT);
    expect(peekPendingLink(2_000)).toBe(EVENT);

    clearPendingLink();
    expect(peekPendingLink(2_000)).toBeNull();
  });

  it("drops one older than the window, so a later sign-in lands on home", () => {
    rememberPendingLink(EVENT, 0);

    expect(peekPendingLink(PENDING_LINK_MS)).not.toBeNull();
    expect(peekPendingLink(PENDING_LINK_MS + 1)).toBeNull();
    expect(peekPendingLink(0)).toBeNull();
  });

  it("keeps the time it was first kept across the gate's renders", () => {
    rememberPendingLink(EVENT, 0);
    rememberPendingLink(EVENT, 10_000);
    expect(peekPendingLink(PENDING_LINK_MS + 1)).toBeNull();
  });

  it("keeps only the newest link", () => {
    rememberPendingLink(EVENT, 0);
    rememberPendingLink("/suggestion?id=s1", 10);

    expect(peekPendingLink(20)).toBe("/suggestion?id=s1");
  });

  it.each(["/", "/chat"])(
    "isn't replaced by opening the app from its icon, at %s",
    (address) => {
      rememberPendingLink(EVENT, 0);
      rememberPendingLink(address, 10);
      expect(peekPendingLink(20)).toBe(EVENT);

      clearPendingLink();
      rememberPendingLink(address, 0);
      expect(peekPendingLink(0)).toBeNull();
    },
  );
});

describe("screenAddress", () => {
  it("writes the screen in front as one path, whatever order its parameters came in", () => {
    expect(screenAddress("/calendar", {})).toBe("/calendar");
    expect(screenAddress("/channel", { message: "m1", channel: "c1" })).toBe(
      "/channel?channel=c1&message=m1",
    );
    expect(screenAddress("/channel", { channel: "c1", message: "m1" })).toBe(
      "/channel?channel=c1&message=m1",
    );
  });

  it("keeps an id as it was written, and leaves out a parameter with no value", () => {
    expect(screenAddress("/suggestion", { id: "a&b", new: undefined })).toBe(
      "/suggestion?id=a%26b",
    );
  });
});
