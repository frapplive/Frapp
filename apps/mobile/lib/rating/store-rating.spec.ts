import { requireOptionalNativeModule } from "expo";
import { afterEach, describe, expect, it, vi } from "vitest";
import { storeRating } from "./store-rating.native";

const optional = vi.mocked(requireOptionalNativeModule);

/** An over-the-air update puts this in builds that lack the module (#9409). */
describe("storeRating on a phone", () => {
  afterEach(() => {
    optional.mockReset();
    optional.mockImplementation(() => ({}) as never);
  });

  it("is null in a build made without the store's module, and throws nothing", () => {
    optional.mockImplementation(() => null);
    expect(storeRating()).toBeNull();
  });

  it("is the module `expo-store-review` registers, in a build that has it", () => {
    const module = { isAvailableAsync: vi.fn(), requestReview: vi.fn() };
    optional.mockImplementation(
      (name) => (name === "ExpoStoreReview" ? module : null) as never,
    );
    expect(storeRating()).toBe(module);
  });
});
