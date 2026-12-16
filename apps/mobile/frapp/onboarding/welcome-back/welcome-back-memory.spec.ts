import { beforeEach, describe, expect, it, vi } from "vitest";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { HELD_ACCOUNTS_MAX } from "@repo/hooks/welcome-back";
import {
  hydrateWelcomeBackMemory,
  owesSignedInCard,
  rememberHeldAccount,
  resetWelcomeBackMemoryForTests,
  settleSignedInCard,
} from "./welcome-back-memory";

/** What the phone keeps for Welcome back (#6564): client-only, per install. */
describe("the phone's Welcome back memory (#6564)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetWelcomeBackMemoryForTests();
  });

  it("keeps what a past run left, and what this run added before reading it", async () => {
    vi.mocked(AsyncStorage.getItem).mockImplementation(async (key: string) =>
      key === "frapp.mobile.accounts-held" ? '["u-old"]' : null,
    );
    rememberHeldAccount("u-new");
    await hydrateWelcomeBackMemory();
    rememberHeldAccount("u-third");
    await vi.waitFor(() =>
      expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(
        "frapp.mobile.accounts-held",
        JSON.stringify(["u-old", "u-new", "u-third"]),
      ),
    );
  });

  it("a remember before the first read never overwrites what a past run stored (#6564 review)", async () => {
    vi.mocked(AsyncStorage.getItem).mockImplementation(async (key: string) =>
      key === "frapp.mobile.accounts-held" ? '["u-a","u-b"]' : null,
    );
    // Joining's welcome on a cold launch, before the gate reads the memory.
    rememberHeldAccount("u-new");
    await vi.waitFor(() =>
      expect(AsyncStorage.setItem).toHaveBeenCalledWith(
        "frapp.mobile.accounts-held",
        JSON.stringify(["u-a", "u-b", "u-new"]),
      ),
    );
    expect(AsyncStorage.setItem).not.toHaveBeenCalledWith(
      "frapp.mobile.accounts-held",
      JSON.stringify(["u-new"]),
    );
  });

  it("keeps the merged list capped (#6564 review)", async () => {
    const stored = Array.from({ length: HELD_ACCOUNTS_MAX }, (_, i) => `u${i}`);
    vi.mocked(AsyncStorage.getItem).mockImplementation(async (key: string) =>
      key === "frapp.mobile.accounts-held" ? JSON.stringify(stored) : null,
    );
    rememberHeldAccount("u-new");
    await vi.waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalled());
    const written = JSON.parse(
      String(vi.mocked(AsyncStorage.setItem).mock.lastCall?.[1]),
    ) as string[];
    expect(written).toHaveLength(HELD_ACCOUNTS_MAX);
    expect(written.at(-1)).toBe("u-new");
    expect(written).not.toContain("u0");
  });

  it("an unreadable store is a fresh install", async () => {
    vi.mocked(AsyncStorage.getItem).mockRejectedValue(new Error("locked"));
    await expect(hydrateWelcomeBackMemory()).resolves.toBeUndefined();
  });

  it("owes the card once, and forgets it when settled", () => {
    owesSignedInCard("u-jordan");
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      "frapp.mobile.signed-in-card",
      "u-jordan",
    );
    settleSignedInCard();
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(
      "frapp.mobile.signed-in-card",
    );
  });
});
