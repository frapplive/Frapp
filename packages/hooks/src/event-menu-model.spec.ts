import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useEventMenuModel } from "./event-menu-model";

const disabledRows = (held: boolean) => {
  const { result } = renderHook(() =>
    useEventMenuModel({
      grants: { edit: true, create: true, delete: true, maker: "me" },
      held,
      make: (key, row) => ({ key, disabled: row.disabled }),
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
  return JSON.stringify(
    result.current.entriesFor({
      id: "e1",
      name: "Dinner",
      start_time: "2027-01-05T18:00:00Z",
    }),
  );
};

describe("useEventMenuModel", () => {
  it("greys Edit, Duplicate and Delete while changes are held, and no other", () => {
    const rows = disabledRows(true);
    for (const key of ["edit", "duplicate", "delete"])
      expect(rows).toContain(`{"key":"${key}","disabled":true}`);
    expect(rows).toContain('{"key":"copyLink","disabled":false}');
    expect(disabledRows(false)).not.toContain('"disabled":true');
  });
});
