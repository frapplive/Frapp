import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { redirectSystemPath } from "@/app/+native-intent";
import { openedLinksWaiting, settleOpenedLinks } from "./link-opened";
import * as systemLink from "./system-link";

/**
 * The file expo-router hands every link the system opens the app with.
 * `system-link.spec.ts` covers what each address opens; this holds that the
 * app opens it and records it. Here because a spec under `app/` ships as a
 * route module.
 */
const ORIGIN = "https://app.frapp.live";

beforeEach(() => {
  vi.stubEnv("EXPO_PUBLIC_APP_URL", ORIGIN);
  settleOpenedLinks(true);
});

afterEach(() => {
  settleOpenedLinks(true);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("redirectSystemPath", () => {
  it("opens a dashboard link's own screen, and notes it as the link that started the app", () => {
    expect(
      redirectSystemPath({
        path: `${ORIGIN}/suggestions?suggestion=s1`,
        initial: true,
      }),
    ).toBe("/suggestion?id=s1");
    expect(openedLinksWaiting()).toEqual([
      { page: "suggestions", opened: "asked", cold: true },
    ]);
  });

  it("notes a link opened over a running app apart, and how much of it opened", () => {
    expect(
      redirectSystemPath({
        path: `${ORIGIN}/events?event=e1&edit=1`,
        initial: false,
      }),
    ).toBe("/event?id=e1");
    expect(openedLinksWaiting()).toEqual([
      { page: "events", opened: "nearest", cold: false },
    ]);
  });

  it("opens the app's own link and notes nothing", () => {
    expect(
      redirectSystemPath({
        path: "frapp://event-details?id=e1",
        initial: false,
      }),
    ).toBe("/event?id=e1");
    expect(openedLinksWaiting()).toEqual([]);
  });

  it("hands the link on as it came when reading it fails, never throwing", () => {
    vi.spyOn(systemLink, "readSystemLink").mockImplementation(() => {
      throw new Error("unreadable");
    });
    const path = `${ORIGIN}/suggestions`;
    expect(redirectSystemPath({ path, initial: true })).toBe(path);
  });
});
