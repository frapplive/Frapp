import { describe, expect, it, vi } from "vitest";
import { ASK_STARTER_KEY_PREFIX, askStarterStore } from "./ask-starter";

/**
 * Where a device keeps Ask's first-open starter (#4904): localStorage on
 * web (answers at once), AsyncStorage on the phone (answers later). One
 * store for both, under each device's own key.
 */

function memory(async: boolean) {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: vi.fn((key: string) =>
      async ? Promise.resolve(kept.get(key) ?? null) : (kept.get(key) ?? null),
    ),
    setItem: vi.fn((key: string, value: string) => {
      kept.set(key, value);
      return async ? Promise.resolve() : undefined;
    }),
  };
}

describe.each([
  ["web", false, ASK_STARTER_KEY_PREFIX.web],
  ["phone", true, ASK_STARTER_KEY_PREFIX.phone],
] as const)("the %s's starter store", (_device, async, keyPrefix) => {
  it("keeps it per member, with whether Frapp could act", async () => {
    const storage = memory(async);
    const store = askStarterStore({ storage: () => storage, keyPrefix });
    expect(await store.read("ana")).toBeNull();
    expect(await store.write("ana", "act")).toBe(true);
    expect(await store.read("ana")).toBe("act");
    expect(storage.kept.get(`${keyPrefix}ana`)).toBe("act");
    // A second account on the same device gets its own first open.
    expect(await store.read("ben")).toBeNull();
    // Anything else on the key is no record.
    storage.kept.set(`${keyPrefix}cy`, "1");
    expect(await store.read("cy")).toBeNull();
  });

  it("answers, never throws, when the device can't read or keep it", async () => {
    const broken = memory(async);
    broken.getItem.mockImplementation(() => {
      throw new Error("locked");
    });
    broken.setItem.mockImplementation(() =>
      Promise.reject(new Error("full")),
    );
    const store = askStarterStore({ storage: () => broken, keyPrefix });
    expect(await store.read("ana")).toBeUndefined();
    expect(await store.write("ana", "ask")).toBe(false);
  });
});

it("answers, never throws, when reaching the storage throws (site data blocked)", async () => {
  const store = askStarterStore({
    storage: () => {
      throw new DOMException("blocked", "SecurityError");
    },
    keyPrefix: ASK_STARTER_KEY_PREFIX.web,
  });
  await expect(store.read("me")).resolves.toBeUndefined();
  await expect(store.write("me", "ask")).resolves.toBe(false);
});

it("keeps the keys each device wrote before they shared a store", () => {
  // Changing either would show every member the starter again.
  expect(ASK_STARTER_KEY_PREFIX).toEqual({
    web: "frapp.web.ask-starter-seen:",
    phone: "frapp.mobile.ask-starter-seen:",
  });
});
