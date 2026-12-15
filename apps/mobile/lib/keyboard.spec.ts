import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The module caches its load attempt, so each test re-imports a fresh copy.
const constantsState = vi.hoisted(() => ({
  executionEnvironment: "storeClient",
}));

vi.mock("expo-constants", () => ({
  default: {
    get executionEnvironment() {
      return constantsState.executionEnvironment;
    },
  },
  ExecutionEnvironment: {
    Bare: "bare",
    Standalone: "standalone",
    StoreClient: "storeClient",
  },
}));

type KeyboardControllerModule =
  typeof import("react-native-keyboard-controller");

const FAKE_MODULE = {
  KeyboardProvider: "KeyboardProvider",
} as unknown as KeyboardControllerModule;

async function importKeyboard() {
  return await import("./keyboard");
}

/** Which path the module took, read off what the guarded provider renders. */
function pathOf(keyboard: Awaited<ReturnType<typeof importKeyboard>>) {
  const element = keyboard.KeyboardProviderGuarded({ children: null });
  return (element.type as unknown) === "KeyboardProvider"
    ? "native"
    : "fallback";
}

describe("keyboard isolation module", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("reports the fallback path in Expo Go and never invokes the loader", async () => {
    constantsState.executionEnvironment = "storeClient";
    const keyboard = await importKeyboard();
    const loader = vi.fn(() => FAKE_MODULE);
    keyboard.setKeyboardControllerLoaderForTests(loader);

    expect(pathOf(keyboard)).toBe("fallback");
    // The crash-prevention property itself: in Expo Go the package must never
    // be loaded, not merely reported as unavailable.
    expect(loader).not.toHaveBeenCalled();
  });

  it("reports the native path outside Expo Go", async () => {
    constantsState.executionEnvironment = "bare";
    const keyboard = await importKeyboard();
    keyboard.setKeyboardControllerLoaderForTests(() => FAKE_MODULE);

    expect(pathOf(keyboard)).toBe("native");
  });

  it("caches the fallback decision across calls", async () => {
    constantsState.executionEnvironment = "storeClient";
    const keyboard = await importKeyboard();
    const loader = vi.fn(() => FAKE_MODULE);
    keyboard.setKeyboardControllerLoaderForTests(loader);

    expect(pathOf(keyboard)).toBe("fallback");
    // Flipping the environment after the first read must not change the
    // answer — the decision is made once per app launch.
    constantsState.executionEnvironment = "bare";
    expect(pathOf(keyboard)).toBe("fallback");
    expect(loader).not.toHaveBeenCalled();
  });

  it("loads the native module exactly once across calls", async () => {
    constantsState.executionEnvironment = "bare";
    const keyboard = await importKeyboard();
    const loader = vi.fn(() => FAKE_MODULE);
    keyboard.setKeyboardControllerLoaderForTests(loader);

    expect(pathOf(keyboard)).toBe("native");
    expect(pathOf(keyboard)).toBe("native");
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("keyboard.tsx never imports the package statically", () => {
    // The suite-wide vi.mock of react-native-keyboard-controller would make a
    // static ESM import invisible to every test while crashing Expo Go at
    // launch (lint exempts lib/keyboard.tsx by design), so pin the source
    // shape itself: only the lazy require inside the loader is allowed.
    // fileURLToPath, not URL.pathname — pathname keeps percent-encoding, so a
    // checkout under a path with a space would ENOENT here.
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "keyboard.tsx"),
      "utf8",
    );

    // `export ... from` is a static import to Metro too, and subpath
    // specifiers load the package just the same — ban all of them.
    expect(source).not.toMatch(
      /^(import|export)[^;]*["']react-native-keyboard-controller(\/[^"']*)?["']/m,
    );
    expect(source).toMatch(/require\("react-native-keyboard-controller"\)/);
  });
});

/**
 * The composer's bottom edge (#7626), as a measured layout rule: the space
 * under the box on each platform with the keyboard up and down, at an
 * iPhone's 34-point home bar and at none.
 */
/**
 * The composer's foot on a store build (#8028): the area's lift plus this
 * pad, from the screen's bottom, is the larger of the resting pad and the
 * keyboard plus the gap, frame by frame, so it never steps.
 */
describe("followedBottomPad", () => {
  const gap = 8;
  it("rests clear of the home bar, and a gap off a bare edge", async () => {
    const { followedBottomPad } = await import("./keyboard");
    expect(followedBottomPad(0, 34, gap)).toBe(34);
    expect(followedBottomPad(0, 0, gap)).toBe(gap);
  });

  it("puts the box a gap over the keyboard at every height, on both platforms' lift", async () => {
    const { followedBottomPad, keyboardLift } = await import("./keyboard");
    for (const inset of [0, 24, 34, 48]) {
      for (let keyboard = 0; keyboard <= 400; keyboard += 2) {
        const foot =
          keyboardLift(keyboard, inset) +
          followedBottomPad(keyboard, inset, gap);
        expect(foot).toBe(Math.max(Math.max(inset, gap), keyboard + gap));
      }
    }
  });
});

describe("screenBottomPad", () => {
  const gap = 8;
  it("rests the box one gap over an iPhone's keyboard on the fallback path, the home bar's inset dropped", async () => {
    const { screenBottomPad } = await import("./keyboard");
    // The area rose by the keyboard's whole height: 34 + 8 under the box
    // was the gap testers saw.
    expect(
      screenBottomPad({ keyboardUp: true, bottomInset: 34, gap, os: "ios" }),
    ).toBe(gap);
  });

  it("keeps the inset under it on Android, whose area rose by the keyboard less the inset", async () => {
    const { keyboardLift, screenBottomPad } = await import("./keyboard");
    const keyboard = 300;
    const inset = 24;
    const pad = screenBottomPad({
      keyboardUp: true,
      bottomInset: inset,
      gap,
      os: "android",
    });
    // The box's foot, from the screen's bottom: the area's lift plus the pad.
    expect(keyboardLift(keyboard, inset) + pad).toBe(keyboard + gap);
  });

  it("sits clear of the home bar with the keyboard down, and a gap off a bare edge", async () => {
    const { screenBottomPad } = await import("./keyboard");
    for (const os of ["ios", "android"] as const) {
      expect(
        screenBottomPad({ keyboardUp: false, bottomInset: 34, gap, os }),
      ).toBe(34);
      expect(
        screenBottomPad({ keyboardUp: false, bottomInset: 0, gap, os }),
      ).toBe(gap);
    }
  });
});
