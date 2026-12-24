import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { keepAnimatedPlaces } from "./keep-animated-places";

const require = createRequire(import.meta.url);
const reanimated = dirname(
  require.resolve("react-native-reanimated/package.json"),
);
const read = (...path: string[]) => readFileSync(join(...path), "utf8");

describe("keepAnimatedPlaces (#9029)", () => {
  it("never starts the timer that drops where a view was moved to", () => {
    const start = vi.fn();
    // Shaped as Reanimated's own: the first animated view starts the timer.
    const handover = {
      registerInterval: start,
      registerView() {
        this.registerInterval();
      },
    };
    keepAnimatedPlaces(handover);
    handover.registerView();
    expect(start).not.toHaveBeenCalled();
  });

  it("takes the timer from the installed Reanimated by its own path", () => {
    expect(read(__dirname, "animated-value-handover.native.ts")).toContain(
      'require("react-native-reanimated/src/PropsRegistryGarbageCollector")',
    );
  });

  it("stops the one timer the installed Reanimated has, in the copy the app runs", () => {
    const source = read(reanimated, "src/PropsRegistryGarbageCollector.ts");
    expect(source).toMatch(
      /registerInterval\(\) \{\s+this\.intervalId = setInterval\(\s+this\.syncPropsBackToReact/,
    );
    expect(source.match(/syncPropsBackToReact/g)).toHaveLength(2);
    // Metro takes the package's `react-native` entry, so `src` is that copy.
    const { "react-native": entry, exports } = JSON.parse(
      read(reanimated, "package.json"),
    ) as Record<string, unknown>;
    expect({ entry, exports }).toEqual({
      entry: "src/index",
      exports: undefined,
    });
  });

  it("is still needed: the installed Reanimated drops a value by its age alone", () => {
    expect(
      read(
        reanimated,
        "Common/cpp/reanimated/Fabric/updates/AnimatedPropsRegistry.cpp",
      ),
      "Reanimated now keeps a value until React has it: delete keep-animated-places.ts, animated-value-handover.ts, its .native.ts, this spec and the import in app/_layout.tsx.",
    ).toContain("removeUpdatesOlderThanTimestamp(cleanupTimestamp)");
  });

  it("is loaded before anything is drawn", () => {
    expect(read(__dirname, "../app/_layout.tsx")).toContain(
      'import "@/lib/keep-animated-places";',
    );
  });
});
