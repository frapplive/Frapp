import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useEventMenuModel } from "./event-menu-model";

const rowsWhile = (hold: string | null, withEdit = true) => {
  const { result } = renderHook(() =>
    useEventMenuModel({
      grants: { edit: true, create: true, delete: true, maker: "me" },
      hold,
      make: (key, row) => ({
        key,
        disabled: row.disabled,
        detail: row.detail,
      }),
      moves: {
        edit: vi.fn(),
        duplicate: vi.fn(),
        copyLink: vi.fn(),
        sendInChat: vi.fn(),
      },
      remove: { isPending: false, mutate: vi.fn() },
      tell: vi.fn(),
    }),
  );
  return result.current
    .entriesFor(
      { id: "e1", name: "Dinner", start_time: "2027-01-05T18:00:00Z" },
      { withEdit },
    )
    .filter((row) => row !== "separator");
};

describe("useEventMenuModel", () => {
  it("greys Edit, Duplicate and Delete while changes are held, and no other", () => {
    const greyed = rowsWhile("You're offline")
      .filter((row) => row.disabled)
      .map((row) => row.key);
    expect(greyed).toEqual(["edit", "duplicate", "delete"]);
    expect(rowsWhile(null).filter((row) => row.disabled)).toEqual([]);
  });

  it("says why once, on the first row it greys", () => {
    const said = (withEdit: boolean) =>
      rowsWhile("You're offline", withEdit).flatMap((row) =>
        row.detail ? [[row.key, row.detail]] : [],
      );
    expect(said(true)).toEqual([["edit", "You're offline"]]);
    expect(said(false)).toEqual([["duplicate", "You're offline"]]);
    expect(rowsWhile(null).filter((row) => row.detail)).toEqual([]);
  });
});
