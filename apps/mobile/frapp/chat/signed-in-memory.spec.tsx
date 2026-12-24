import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  resetSignedInMemoryForTests,
  settleSignedIn,
  useSettledAccounts,
} from "./signed-in-memory";

const KEY = "frapp.mobile.accounts-held";

/** Which accounts this phone has nothing more to say to after signing in. */
describe("the phone's settled accounts", () => {
  let tree: ReactTestRenderer | undefined;
  let settled: readonly string[] | undefined;
  function Peek() {
    settled = useSettledAccounts().settled;
    return null;
  }
  async function peek() {
    await act(async () => {
      tree = create(<Peek />);
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    resetSignedInMemoryForTests();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.mocked(AsyncStorage.getItem).mockResolvedValue(null);
  });

  it("isn't known until storage has been read", async () => {
    let answer: (value: string | null) => void = () => undefined;
    vi.mocked(AsyncStorage.getItem).mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    await peek();
    expect(settled).toBeUndefined();
    // Settling an account can't stand in for the read.
    act(() => settleSignedIn("u-new"));
    expect(settled).toBeUndefined();
    await act(async () => answer('["u-old"]'));
    expect(settled).toEqual(["u-old", "u-new"]);
  });

  it("adds to what a past run stored, never over it", async () => {
    vi.mocked(AsyncStorage.getItem).mockResolvedValue('["u-a","u-b"]');
    settleSignedIn("u-new");
    await vi.waitFor(() =>
      expect(vi.mocked(AsyncStorage.setItem).mock.calls).toEqual([
        [KEY, JSON.stringify(["u-a", "u-b", "u-new"])],
      ]),
    );
    settleSignedIn("u-third");
    await vi.waitFor(() =>
      expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(
        KEY,
        JSON.stringify(["u-a", "u-b", "u-new", "u-third"]),
      ),
    );
  });

  it("an unreadable store is a fresh install", async () => {
    vi.mocked(AsyncStorage.getItem).mockRejectedValue(new Error("locked"));
    await peek();
    expect(settled).toEqual([]);
  });
});
