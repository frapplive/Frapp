import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChannelAccessOption } from "./channel-access";
import {
  fileAccessOptions,
  fileLimitLine,
  folderAccessStart,
  useFileAccessForm,
} from "./resource-access-forms";
import { ACCESS_WORDS, useFolderAccessForm } from "./resource-access";
import { documentRow } from "./resources-fixtures";
import { sayLateFailuresWith } from "./use-failure-line";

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
        tell: vi.fn(),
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

/** A save whose answer waits for `land` or `fail`. */
function heldSave() {
  const held: { land: (saved?: unknown) => void; fail: () => void }[] = [];
  const mutateAsync = vi.fn(
    () =>
      new Promise((resolve, reject) =>
        held.push({
          land: resolve,
          fail: () => reject(new TypeError("Failed to fetch")),
        }),
      ),
  );
  return {
    save: { mutateAsync, isPending: false } as never,
    mutateAsync,
    held,
  };
}

describe.each(["file", "folder"] as const)("a %s's save, left", (of) => {
  const errorToast = vi.fn<
    (said: { line: string; retry?: () => void }) => number
  >(() => 1);
  beforeEach(() => {
    errorToast.mockClear();
    sayLateFailuresWith({ errorToast, dismissToast: vi.fn(() => true) });
  });
  afterEach(() => sayLateFailuresWith(null));

  async function leftWhileSaving() {
    const { save, mutateAsync, held } = heldSave();
    const tell = vi.fn();
    const onSaved = vi.fn();
    const folder = {
      id: "f1",
      view_access: null,
      edit_access: null,
      manage_access: null,
    } as never;
    const view = renderHook((): { submit: () => void } =>
      of === "file"
        ? useFileAccessForm({
            doc: { id: "d1", who_can_see: ["role:treasurer"] },
            locked: [],
            save,
            tell,
            onSaved,
          })
        : useFolderAccessForm({
            folder,
            start: folderAccessStart(folder, {
              options: [],
              kept_tiers: [],
              outranking: [],
            }),
            inside: 2,
            save,
            reread: async () => ({ data: [folder] }),
            tell,
            onSaved,
          }),
    );
    await act(async () => view.result.current.submit());
    view.unmount();
    return { mutateAsync, held, tell, onSaved };
  }

  it("says that it failed wherever the member is, and Try again saves", async () => {
    const { mutateAsync, held, tell, onSaved } = await leftWhileSaving();
    await act(async () => held[0]!.fail());
    expect(errorToast).toHaveBeenCalledOnce();
    const said = errorToast.mock.calls[0]![0];
    expect(said.line).toContain(ACCESS_WORDS.cantSave);
    await act(async () => said.retry!());
    expect(mutateAsync).toHaveBeenCalledTimes(2);
    await act(async () =>
      held[1]!.land({ folders_inside_changed: 2, folders_inside_kept: 0 }),
    );
    expect(tell).toHaveBeenCalledOnce();
    // The pane it would close is another's by now.
    expect(onSaved).not.toHaveBeenCalled();
  });
});
