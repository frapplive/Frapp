import {
  act,
  cleanup,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DirectoryRow } from "@repo/hooks";
import { GiveRoleBar, useGiveRoleMode } from "./give-role-mode";

/**
 * Giving one role to several members (R8Bulk, #6454 3D4): the mode's choice,
 * the four answers a member can get back, and Try those again, which asks
 * again for the ones whose save broke and no one else.
 */

const state = vi.hoisted(() => ({
  mutate: vi.fn(),
  answers: [] as {
    member_id: string;
    outcome: string;
    message: string | null;
  }[],
}));

vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useGiveRole: () => ({ mutate: state.mutate, isPending: false }),
}));

const DIR = {
  roles: [{ id: "new", name: "New Member" }],
  givableRoles: [{ id: "new", name: "New Member" }],
} as never;

const row = (id: string, name: string) =>
  ({ member: { id, user_id: `u-${id}` }, name }) as unknown as DirectoryRow;

beforeEach(() => {
  vi.clearAllMocks();
  state.mutate.mockImplementation(
    (
      body: { member_ids: string[] },
      { onSuccess }: { onSuccess: (a: typeof state.answers) => void },
    ) =>
      onSuccess(
        state.answers.filter((a) => body.member_ids.includes(a.member_id)),
      ),
  );
});
afterEach(cleanup);

describe("useGiveRoleMode", () => {
  it("gives the role to the chosen members by membership id and says what happened to each", () => {
    state.answers = [
      { member_id: "m1", outcome: "given", message: null },
      { member_id: "m2", outcome: "already_held", message: null },
      {
        member_id: "m3",
        outcome: "refused",
        message: "They rank above you.",
      },
      { member_id: "m4", outcome: "failed", message: "It broke." },
    ];
    const { result } = renderHook(() => useGiveRoleMode(DIR));
    act(() => result.current.enter());
    for (const id of ["m1", "m2", "m3", "m4"]) {
      act(() => result.current.toggle(row(id, id)));
    }
    act(() => result.current.give("new"));
    expect(state.mutate.mock.calls[0]![0]).toEqual({
      role_id: "new",
      member_ids: ["m1", "m2", "m3", "m4"],
    });
    expect(result.current.resultOf("m1")?.line).toBe("Given");
    expect(result.current.resultOf("m2")?.line).toBe("Already held");
    expect(result.current.resultOf("m3")?.line).toBe(
      "Not given: They rank above you.",
    );
    expect(result.current.resultOf("m4")?.line).toBe("Didn't go through");
    expect(result.current.failedIds).toEqual(["m4"]);

    state.answers = [{ member_id: "m4", outcome: "given", message: null }];
    act(() => result.current.retryFailed());
    expect(state.mutate.mock.calls[1]![0]).toEqual({
      role_id: "new",
      member_ids: ["m4"],
    });
    expect(result.current.resultOf("m4")?.line).toBe("Given");
    expect(result.current.failedIds).toEqual([]);
  });

  it("starts a new round on a new give, so Try those again never sends another role", () => {
    state.answers = [
      { member_id: "m1", outcome: "failed", message: "It broke." },
      { member_id: "m2", outcome: "given", message: null },
    ];
    const { result } = renderHook(() => useGiveRoleMode(DIR));
    act(() => result.current.enter());
    act(() => result.current.toggle(row("m1", "A")));
    act(() => result.current.toggle(row("m2", "B")));
    act(() => result.current.give("new"));
    expect(result.current.failedIds).toEqual(["m1"]);
    // m1 unticked, and another role given to m2 alone.
    act(() => result.current.toggle(row("m1", "A")));
    act(() => result.current.give("other"));
    expect(result.current.resultOf("m1")).toBeNull();
    expect(result.current.failedIds).toEqual([]);
    act(() => result.current.retryFailed());
    expect(state.mutate).toHaveBeenCalledTimes(2);
  });

  it("clears the choice and the answers on leaving", () => {
    state.answers = [{ member_id: "m1", outcome: "given", message: null }];
    const { result } = renderHook(() => useGiveRoleMode(DIR));
    act(() => result.current.enter());
    act(() => result.current.toggle(row("m1", "A")));
    act(() => result.current.give("new"));
    act(() => result.current.leave());
    expect(result.current.on).toBe(false);
    expect(result.current.chosen.size).toBe(0);
    expect(result.current.resultOf("m1")).toBeNull();
  });
});

describe("GiveRoleBar", () => {
  it("says how many are chosen and holds Give a role until someone is", async () => {
    const { result } = renderHook(() => useGiveRoleMode(DIR));
    const { rerender } = render(
      <GiveRoleBar mode={result.current} dir={DIR} />,
    );
    expect(
      screen.getByRole("heading", { name: "0 selected" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Give a role/ })).toBeDisabled();
    act(() => result.current.toggle(row("m1", "A")));
    rerender(<GiveRoleBar mode={result.current} dir={DIR} />);
    expect(
      screen.getByRole("heading", { name: "1 selected" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(result.current.on).toBe(false);
  });
});
