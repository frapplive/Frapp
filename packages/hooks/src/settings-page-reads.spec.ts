import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import {
  SETTINGS_PAGE_READS,
  warmSettingsPage,
  type SettingsReadContext,
} from "./settings-page-reads";
import { mayWarm } from "./warm-reads";
import { BUILT_SETTINGS_PAGES, SETTINGS_PAGES } from "./settings-pages";
import type { FrappClient } from "./use-frapp-client";

const client = {
  GET: vi.fn(async () => ({ data: [], error: undefined })),
} as unknown as FrappClient;

function ctx(
  permissions: string[],
  modules: Record<string, boolean> = {},
): SettingsReadContext {
  return {
    client,
    chapterId: "c1",
    permissions,
    isModuleEnabled: (key) => modules[key] ?? false,
    aiAvailable: true,
    newSettings: true,
  };
}

const keysOf = (id: keyof typeof SETTINGS_PAGE_READS, c: SettingsReadContext) =>
  SETTINGS_PAGE_READS[id](c).map((read) => JSON.stringify(read.queryKey));

// #7605: a page's reads start before the member gets there.
describe("SETTINGS_PAGE_READS", () => {
  it("has an entry for every page, built ones included", () => {
    for (const page of SETTINGS_PAGES) {
      expect(SETTINGS_PAGE_READS[page.id], page.id).toBeTypeOf("function");
    }
    for (const id of BUILT_SETTINGS_PAGES) {
      expect(SETTINGS_PAGE_READS[id], id).toBeTypeOf("function");
    }
  });

  it("reads under the keys the pages' own hooks read", () => {
    const exec = ctx(["*"], { events: true });
    expect(keysOf("roles", exec)).toEqual([
      JSON.stringify(["roles", "c1"]),
      JSON.stringify(["roles", "c1", "tiers"]),
      JSON.stringify(["members", "c1"]),
      JSON.stringify(["roles", "c1", "groups"]),
    ]);
    expect(keysOf("calendar", exec)).toContain(
      JSON.stringify(["event-types", "c1"]),
    );
    expect(keysOf("reports", exec)).toEqual([
      JSON.stringify(["chapter-config", "c1"]),
    ]);
  });

  it("asks nothing a member's grants would be refused", () => {
    const member = ctx(["members:view"], { events: true, points: true });
    expect(keysOf("logs", member)).toEqual([]);
    expect(keysOf("reports", member)).toEqual([]);
    expect(keysOf("chapter-chat", member)).not.toContain(
      JSON.stringify(["channels", "categories"]),
    );
    expect(keysOf("members", member)).not.toContain(
      JSON.stringify(["invites", "c1", "invited"]),
    );
    expect(keysOf("roles", ctx([]))).toEqual([]);
  });

  // The review of #7605 caught these: the page reads each only behind its row.
  describe("Members and invites, row by row", () => {
    const key = (...parts: string[]) => JSON.stringify(parts);

    // The class row takes `members:order` (#6529), not `roles:manage`.
    it("gives a chair with only the pledge-class row its one read", () => {
      expect(keysOf("members", ctx(["members:order", "members:view"]))).toEqual(
        [key("pledge-classes", "c1")],
      );
      expect(keysOf("members", ctx(["roles:manage", "members:view"]))).toEqual(
        [],
      );
    });

    it("never asks the invite routes without members:invite", () => {
      const keys = keysOf(
        "members",
        ctx(["chapter-config:view", "chapter-config:manage"]),
      );
      expect(keys).not.toContain(key("invite-roles", "c1"));
      expect(keys).not.toContain(key("invites", "c1", "invited"));
      expect(keys).not.toContain(key("invites", "c1", "chapter-link"));
      expect(keys).toContain(key("custom-fields", "c1"));
    });

    it("never asks the field routes without the chapter's config grants", () => {
      const keys = keysOf("members", ctx(["members:invite", "members:view"]));
      expect(keys).not.toContain(key("custom-fields", "c1"));
      expect(keys).toEqual(
        expect.arrayContaining([
          key("invites", "c1", "invited"),
          key("invites", "c1", "chapter-link"),
          key("invite-roles", "c1"),
        ]),
      );
    });
  });

  it("reads the chapter's AI switches on Frapp Intelligence only for whoever has their page", () => {
    // A config reader has the page read-only since #7900, as today's AI tab.
    expect(keysOf("intelligence", ctx(["chapter-config:view"]))).toEqual([
      JSON.stringify(["ai", "settings", "c1"]),
    ]);
    expect(keysOf("intelligence", ctx(["members:view"]))).toEqual([]);
    expect(keysOf("intelligence", ctx(["*"]))).toEqual([
      JSON.stringify(["ai", "settings", "c1"]),
    ]);
    // A council's routes refuse them.
    expect(keysOf("intelligence", { ...ctx(["*"]), council: true })).toEqual(
      [],
    );
  });

  it("never reads the config ahead for a council's profile (#7695)", () => {
    const keys = keysOf("chapter-profile", { ...ctx(["*"]), council: true });
    expect(keys).not.toContain(JSON.stringify(["chapter-config", "c1"]));
    expect(keysOf("chapter-profile", ctx(["*"]))).toContain(
      JSON.stringify(["chapter-config", "c1"]),
    );
  });

  it("reads nothing for a feature page whose module is off", () => {
    const exec = ctx(["*"]);
    for (const id of [
      "calendar",
      "meetings",
      "resources",
      "points-and-hours",
      "recruitment",
    ] as const) {
      expect(keysOf(id, exec), id).toEqual([]);
    }
  });

  it("never fetches the interest form ahead, whose first read creates it", () => {
    const keys = keysOf("recruitment", ctx(["*"], { rush: true })).join();
    expect(keys).not.toContain("interest-form");
  });
});

describe("mayWarm", () => {
  it("warms unless the connection asks to save data or is 2G-class", () => {
    expect(mayWarm(undefined)).toBe(true);
    expect(mayWarm({ effectiveType: "4g" })).toBe(true);
    expect(mayWarm({ saveData: true, effectiveType: "4g" })).toBe(false);
    expect(mayWarm({ effectiveType: "2g" })).toBe(false);
    expect(mayWarm({ effectiveType: "slow-2g" })).toBe(false);
  });
});

describe("warmSettingsPage", () => {
  it("starts the page's reads, a list's first page included", () => {
    const queryClient = new QueryClient();
    const one = vi.spyOn(queryClient, "prefetchQuery");
    const list = vi.spyOn(queryClient, "prefetchInfiniteQuery");
    warmSettingsPage(queryClient, ctx(["*"]), "logs");
    expect(list).toHaveBeenCalledTimes(1);
    expect(one).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ["members", "c1", "roster"] }),
    );
  });

  it("starts nothing on a data-saver connection", () => {
    const queryClient = new QueryClient();
    const one = vi.spyOn(queryClient, "prefetchQuery");
    warmSettingsPage(queryClient, ctx(["*"]), "roles", { saveData: true });
    expect(one).not.toHaveBeenCalled();
  });
});
