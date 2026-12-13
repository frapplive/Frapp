import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.hoisted(() =>
  vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
);
vi.mock("next/navigation", () => ({ redirect }));

import { BUILT_SETTINGS_PAGES } from "@repo/hooks/settings-pages";
import { CURRENT_APP_PARAM } from "../preview.js";
import { followOldSettingsLink } from "./old-links";

/** Where the window's page sends a query, or `null` when it draws. */
function sent(query: Record<string, string | string[]>): string | null {
  try {
    followOldSettingsLink(query);
    return null;
  } catch (error) {
    return (error as Error).message.replace(/^redirect:/, "");
  }
}

describe("an old settings link at the window's address (3F10, #7452)", () => {
  beforeEach(() => {
    redirect.mockClear();
  });

  it("draws the window for its own address", () => {
    expect(sent({})).toBeNull();
    expect(sent({ from: "app" })).toBeNull();
  });

  it("goes on to the page in the window", () => {
    expect(sent({ tab: "roles", role: "r1" })).toBe(
      "/settings/chapter/roles?view=role&item=r1",
    );
    expect(sent({ section: "blocked" })).toBe("/settings/chat?view=blocked");
    // A repeated parameter reads as its first.
    expect(sent({ tab: ["org", "roles"] })).toBe("/settings/chapter/profile");
  });

  it("sends a link with a parameter only today's page reads back there, marked for it", () => {
    const to = new URL(
      sent({ section: "apps", gcal: "confirm" })!,
      "http://frapp.test",
    );
    expect(to.pathname).toBe("/preferences");
    expect(to.searchParams.get("section")).toBe("apps");
    expect(to.searchParams.get(CURRENT_APP_PARAM)).toBe("0");
  });

  it("brings Stripe's return to Plan and billing with its outcome (#7713)", () => {
    expect(sent({ tab: "billing", checkout: "success" })).toBe(
      "/settings/chapter/billing?checkout=success",
    );
    expect(sent({ tab: "billing", checkout: "cancelled" })).toBe(
      "/settings/chapter/billing?checkout=cancelled",
    );
  });

  it("opens Logs once it is built, today's Logs until then", () => {
    const to = sent({ tab: "logs" })!;
    expect(
      (BUILT_SETTINGS_PAGES as readonly string[]).includes("logs")
        ? to
        : new URL(to, "http://frapp.test").pathname,
    ).toBe(
      (BUILT_SETTINGS_PAGES as readonly string[]).includes("logs")
        ? "/settings/chapter/logs"
        : "/settings",
    );
  });
});
