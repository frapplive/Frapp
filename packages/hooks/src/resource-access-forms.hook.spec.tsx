import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ChannelAccessOption } from "./channel-access";
import { fileAccessOptions, useFileAccessForm } from "./resource-access-forms";

/**
 * A file's "Who can see" (3C9, #7301): what its picker offers, and that the
 * tiers a member can't leave off always read as picked.
 */
function option(
  entry: string,
  kind: string,
  overrides: Partial<ChannelAccessOption> = {},
): ChannelAccessOption {
  return {
    entry,
    kind,
    id: entry,
    name: entry,
    color: null,
    tier_id: null,
    user_ids: [],
    ...overrides,
  };
}

function choices(options: ChannelAccessOption[]) {
  return {
    options,
    optionsState: "ready" as const,
    locked: [],
    canLimit: true,
  };
}

describe("fileAccessOptions", () => {
  it("offers tiers and roles, and leaves out groups", () => {
    const offered = fileAccessOptions(
      choices([
        option("tier:officers", "tier"),
        option("role:treasurer", "role"),
        option("group:class-2026", "group"),
      ]),
    );
    expect(offered.map((entry) => entry.entry)).toEqual([
      "tier:officers",
      "role:treasurer",
    ]);
  });

  it("leaves out a hidden option, such as Everyone", () => {
    const offered = fileAccessOptions(
      choices([
        option("role:everyone", "role", { hidden: true }),
        option("role:treasurer", "role"),
      ]),
    );
    expect(offered.map((entry) => entry.entry)).toEqual(["role:treasurer"]);
  });
});

describe("useFileAccessForm", () => {
  function render(whoCanSee: string[] | null, locked: string[]) {
    return renderHook(() =>
      useFileAccessForm({
        doc: { id: "d1", who_can_see: whoCanSee },
        locked,
        save: { mutate: vi.fn(), isPending: false } as never,
        onSaved: vi.fn(),
      }),
    ).result.current;
  }

  it("shows a locked tier as picked even when the list leaves it off", () => {
    const form = render(["role:treasurer"], ["tier:Officers"]);
    // Matched without regard to case, as the fixed set is.
    expect(form.isPicked("tier:officers")).toBe(true);
    expect(form.isFixed("tier:officers")).toBe(true);
  });

  it("shows an entry as picked only when it is on the list", () => {
    const form = render(["role:treasurer"], []);
    expect(form.isPicked("role:treasurer")).toBe(true);
    expect(form.isPicked("role:secretary")).toBe(false);
  });
});
