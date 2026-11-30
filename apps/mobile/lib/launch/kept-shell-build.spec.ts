/**
 * #6061 step 4: the build tag is what keeps a new build or over-the-air
 * update from drawing rows an older one wrote.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({
  version: "ios/1.4.0+31" as string | undefined,
}));
vi.mock("@/lib/client-version", () => ({
  readClientVersion: () => native.version,
}));
const updates = vi.hoisted(() => ({ updateId: null as string | null }));
vi.mock("expo-updates", () => ({
  get updateId() {
    return updates.updateId;
  },
}));

import { keptShellBuild } from "./kept-shell-build";

beforeEach(() => {
  native.version = "ios/1.4.0+31";
  updates.updateId = null;
});

describe("keptShellBuild", () => {
  it("names the store build when no update is running", () => {
    expect(keptShellBuild()).toBe("ios/1.4.0+31|embedded");
  });

  it("changes with the over-the-air update, so an update never reads the last one's rows", () => {
    updates.updateId = "a1b2";
    const first = keptShellBuild();
    updates.updateId = "c3d4";

    expect(first).toBe("ios/1.4.0+31|a1b2");
    expect(keptShellBuild()).not.toBe(first);
  });

  it("changes with the native build", () => {
    const before = keptShellBuild();
    native.version = "ios/1.5.0+32";

    expect(keptShellBuild()).not.toBe(before);
  });

  it("reads as dev in Expo Go, which names no native build", () => {
    native.version = undefined;

    expect(keptShellBuild()).toBe("dev|embedded");
  });
});
