import { setRecorder } from "@repo/observability/identified-posthog";
import { afterEach, expect, it, vi } from "vitest";
import { goOnTo } from "./go-on";

afterEach(() => {
  setRecorder(null);
  vi.unstubAllGlobals();
});

it("tells the recorder before the page goes, and goes without one", () => {
  const said: string[] = [];
  vi.stubGlobal("location", {
    replace: (address: string) => said.push(address),
  });
  goOnTo("/welcome");
  setRecorder({ goingOn: () => said.push("going on") } as never);
  goOnTo("/join");
  expect(said).toEqual(["/welcome", "going on", "/join"]);
});
