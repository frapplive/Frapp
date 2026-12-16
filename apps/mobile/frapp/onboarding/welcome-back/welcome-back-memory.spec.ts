import { beforeEach, describe, expect, it, vi } from "vitest";
import AsyncStorage from "@react-native-async-storage/async-storage";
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
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(
      "frapp.mobile.accounts-held",
      JSON.stringify(["u-old", "u-new", "u-third"]),
    );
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
