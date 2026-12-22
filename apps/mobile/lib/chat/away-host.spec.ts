import { AppState } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import { awayHost } from "./away-host";

const storage = vi.hoisted(() => ({
  getItem: vi.fn(async (): Promise<string | null> => null),
  setItem: vi.fn(async () => undefined),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: storage,
}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("awayHost", () => {
  it("says the app left and came back, and nothing for the shade", () => {
    let change: (state: string) => void = () => undefined;
    const remove = vi.fn();
    vi.spyOn(AppState, "addEventListener").mockImplementation(
      (_type, listener) => {
        change = listener as (state: string) => void;
        return { remove } as never;
      },
    );
    const heard: boolean[] = [];
    const stop = awayHost.onShowingChange((showing) => heard.push(showing));
    // The notification shade.
    change("inactive");
    change("active");
    expect(heard).toEqual([]);
    // Out, and back.
    change("inactive");
    change("background");
    change("inactive");
    change("active");
    expect(heard).toEqual([false, true]);
    stop();
    expect(remove).toHaveBeenCalled();
  });

  it("reads a storage that fails as no visit", async () => {
    storage.getItem.mockRejectedValueOnce(new Error("full"));
    storage.setItem.mockRejectedValueOnce(new Error("full"));
    await expect(awayHost.read("k")).resolves.toBeNull();
    expect(() => awayHost.write("k", "1")).not.toThrow();
  });
});
