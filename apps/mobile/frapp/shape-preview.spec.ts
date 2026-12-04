import * as SecureStore from "expo-secure-store";
import { describe, expect, it, vi } from "vitest";
import { chooseShape, readShapeChoice } from "./shape-preview";

// The preview's corners-and-spacing switch (#6720). Deleted with it.
describe("the phone's shape pick", () => {
  it("is today's when nothing is kept, or the keychain can't be read", () => {
    // The shared mock has no synchronous read, like the web build.
    expect(readShapeChoice()).toEqual({ set: "today", roundControls: true });
  });

  it("reads a kept pick back", () => {
    const store = SecureStore as unknown as Record<string, unknown>;
    store.getItem = vi.fn(() => '{"set":"tightest","roundControls":false}');
    try {
      expect(readShapeChoice()).toEqual({
        set: "tightest",
        roundControls: false,
      });
    } finally {
      delete store.getItem;
    }
  });

  it("says when a pick couldn't be kept", async () => {
    vi.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(
      new Error("locked"),
    );
    await expect(
      chooseShape({ set: "flat", roundControls: true }),
    ).resolves.toBe("notKept");
  });
});
