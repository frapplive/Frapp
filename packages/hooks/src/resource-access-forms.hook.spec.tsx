import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ChannelAccessOption } from "./channel-access";
import {
  fileAccessOptions,
  fileLimitLine,
  useFileAccessForm,
} from "./resource-access-forms";
import { documentRow } from "./resources-fixtures";

/**
 * A file's Permissions (3C9, #7301): what its picker offers, and that the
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

describe("fileLimitLine", () => {
  const copy = documentRow("Bylaws", { drive_file_id: "d1" });

  it("holds a Drive copy to its folder while Drive follows Frapp (#6598)", () => {
    expect(fileLimitLine(copy, { canLimit: true }, true)).toBe(
      "Google Drive opens this file for everyone who can open its folder.",
    );
    expect(fileLimitLine(copy, { canLimit: true }, false)).toBeNull();
  });

  it("leaves an upload and a file added by its link alone", () => {
    const linked = { ...copy, drive_link_status: "active" as const };
    expect(fileLimitLine(linked, { canLimit: true }, true)).toBeNull();
    expect(
      fileLimitLine(documentRow("Flyer"), { canLimit: true }, true),
    ).toBeNull();
  });

  it("says first that the member can't set one at all", () => {
    expect(fileLimitLine(copy, { canLimit: false }, true)).toBe(
      "Your tier can't set who sees a file.",
    );
  });
});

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
