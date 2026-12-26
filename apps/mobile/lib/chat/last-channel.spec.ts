import { beforeEach, describe, expect, it, vi } from "vitest";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { readRecentChannels, rememberRecentChannel } from "./last-channel";

describe("recently opened channels (#6053)", () => {
  // The setup's AsyncStorage reads back nothing; these need it to keep.
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.mocked(AsyncStorage.getItem).mockImplementation(
      async (key: string) => store.get(key) ?? null,
    );
    vi.mocked(AsyncStorage.setItem).mockImplementation(
      async (key: string, value: string) => {
        store.set(key, value);
      },
    );
  });

  it("keeps the newest first, once, per member and chapter, in the order opened", async () => {
    rememberRecentChannel("u-1", "ch-1", "a");
    rememberRecentChannel("u-1", "ch-1", "b");
    rememberRecentChannel("u-1", "ch-1", "a");
    expect(await readRecentChannels("u-1", "ch-1")).toEqual(["a", "b"]);
    expect(await readRecentChannels("u-2", "ch-1")).toEqual([]);
  });

  it("keys a sole membership with no chapter id", async () => {
    rememberRecentChannel("u-3", null, "x");
    expect(await readRecentChannels("u-3", null)).toEqual(["x"]);
  });
});
