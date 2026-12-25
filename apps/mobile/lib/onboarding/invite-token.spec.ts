import { JOIN_MARK_MS } from "@repo/hooks/join-mark";
import { afterEach, describe, expect, it, vi } from "vitest";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  consumeRememberedInviteToken,
  extractInviteToken,
  extractInviteTokenFromQuery,
  hydrateRememberedInvite,
  inviteKeptThroughSignOut,
  keepInviteThroughSignOut,
  peekRememberedInviteToken,
  REMEMBER_INVITE_MS,
  rememberInviteToken,
  resetRememberedInviteForTests,
  takeInviteTokenFromLink,
  wentInAtInvite,
} from "./invite-token";

afterEach(() => {
  consumeRememberedInviteToken();
  resetRememberedInviteForTests();
  vi.mocked(AsyncStorage.getItem).mockResolvedValue(null);
});

describe("extractInviteToken", () => {
  it("re-exports the shared parser so a pasted join URL still works here", () => {
    expect(
      extractInviteToken("https://app.frapp.live/join?token=invite-abc"),
    ).toBe("invite-abc");
  });

  it("re-exports query seeding so ?invite= and ?code= fill the field", () => {
    const params = new URLSearchParams("invite=from-invite");
    expect(extractInviteTokenFromQuery((key) => params.get(key))).toBe(
      "from-invite",
    );
    expect(
      extractInviteTokenFromQuery((key) =>
        new URLSearchParams("code=from-code").get(key),
      ),
    ).toBe("from-code");
  });
});

describe("rememberInviteToken", () => {
  it("keeps the last non-empty token until consumed", () => {
    rememberInviteToken("first");
    rememberInviteToken(null);
    expect(consumeRememberedInviteToken()).toBe("first");
    expect(consumeRememberedInviteToken()).toBeNull();
  });
});

describe("the remembered invite, across a sign-in and a relaunch (#5625)", () => {
  const KEY = "frapp.mobile.pending-invite";

  it("keeps it on the phone, and forgets it there once taken", async () => {
    rememberInviteToken("tok-1", { wentIn: true });
    await Promise.resolve();
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(
      KEY,
      expect.stringContaining('"token":"tok-1"'),
    );
    consumeRememberedInviteToken();
    await Promise.resolve();
    expect(AsyncStorage.removeItem).toHaveBeenLastCalledWith(KEY);
  });

  it("reads one a past run left, with its mark", async () => {
    const now = Date.now();
    vi.mocked(AsyncStorage.getItem).mockResolvedValueOnce(
      JSON.stringify({ token: "tok-2", wentIn: true, at: now - 60_000 }),
    );
    await hydrateRememberedInvite(now);
    expect(peekRememberedInviteToken()).toBe("tok-2");
    expect(wentInAtInvite("tok-2", now)).toBe(true);
  });

  it("drops one older than an invite lives", async () => {
    const now = Date.now();
    vi.mocked(AsyncStorage.getItem).mockResolvedValueOnce(
      JSON.stringify({
        token: "tok-3",
        wentIn: false,
        at: now - REMEMBER_INVITE_MS - 1,
      }),
    );
    await hydrateRememberedInvite(now);
    expect(peekRememberedInviteToken()).toBeNull();
  });

  it("lets an invite remembered in this run win over the stored one", async () => {
    vi.mocked(AsyncStorage.getItem).mockResolvedValueOnce(
      JSON.stringify({ token: "stale", wentIn: false, at: Date.now() }),
    );
    rememberInviteToken("fresh");
    await hydrateRememberedInvite();
    expect(peekRememberedInviteToken()).toBe("fresh");
  });

  it("lets the mark lapse, and keeps the invite itself", () => {
    rememberInviteToken("tok-4", { wentIn: true });
    expect(wentInAtInvite("tok-4")).toBe(true);
    expect(wentInAtInvite("tok-4", Date.now() + JOIN_MARK_MS + 1)).toBe(false);
    expect(peekRememberedInviteToken()).toBe("tok-4");
  });

  it("marks only the invite that was gone into", () => {
    rememberInviteToken("tok-5", { wentIn: true });
    expect(wentInAtInvite("tok-6")).toBe(false);
    rememberInviteToken("tok-6");
    expect(wentInAtInvite("tok-6")).toBe(false);
  });
});

describe("takeInviteTokenFromLink", () => {
  it("reads an opened link once, so a redeemed invite doesn't come back (#3350)", () => {
    const url = "frapp://join?token=launch-token";
    expect(takeInviteTokenFromLink(url)).toBe("launch-token");
    // `Linking.useURL()` still answers with the launch URL on the next visit.
    expect(takeInviteTokenFromLink(url)).toBeNull();
    // A different link is a new invite.
    expect(takeInviteTokenFromLink("frapp://join?token=second")).toBe("second");
  });

  it("ignores no link, and doesn't spend a link without a token", () => {
    expect(takeInviteTokenFromLink(null)).toBeNull();
    expect(takeInviteTokenFromLink("frapp://chat")).toBeNull();
    expect(takeInviteTokenFromLink("frapp://join?token=after")).toBe("after");
  });
});

describe("keepInviteThroughSignOut (#5775)", () => {
  it("remembers the invite at its door and says it is being kept", () => {
    rememberInviteToken("tok-1", { wentIn: true });
    keepInviteThroughSignOut("tok-1");
    expect(peekRememberedInviteToken()).toBe("tok-1");
    expect(wentInAtInvite("tok-1")).toBe(false);
    expect(inviteKeptThroughSignOut()).toBe(true);
  });

  it("stops being kept once the invite is used or another is remembered", () => {
    keepInviteThroughSignOut("tok-1");
    consumeRememberedInviteToken();
    expect(inviteKeptThroughSignOut()).toBe(false);

    keepInviteThroughSignOut("tok-1");
    rememberInviteToken("tok-2");
    expect(inviteKeptThroughSignOut()).toBe(false);
  });
});
