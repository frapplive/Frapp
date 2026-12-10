import { create } from "react-test-renderer";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  href: [] as unknown[],
}));

vi.mock("expo-router", () => ({
  useLocalSearchParams: () => world.params,
  Redirect: ({ href }: { href: unknown }) => {
    world.href.push(href);
    return null;
  },
}));

import MinutesRoute from "@/app/(app)/minutes";

/**
 * `/minutes`, the Minutes list's old address, forwards to Documents on the
 * Minutes view, carrying an outside arrival's mark so Documents hands it to
 * the new Resources (3C13, #7305).
 */
describe("the /minutes route", () => {
  it("carries an outside arrival's mark on to Documents", () => {
    world.params = { from: "link" };
    act(() => {
      create(<MinutesRoute />);
    });
    expect(JSON.stringify(world.href.at(-1))).toContain("link");
  });

  it("leaves an in-app push unmarked", () => {
    world.params = {};
    act(() => {
      create(<MinutesRoute />);
    });
    expect(JSON.stringify(world.href.at(-1))).not.toContain("link");
    expect(JSON.stringify(world.href.at(-1))).toContain("minutes");
  });
});
