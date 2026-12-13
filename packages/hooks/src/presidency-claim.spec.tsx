import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRESIDENCY_CLAIM_WORDS } from "@repo/validation";

const state = vi.hoisted(() => ({
  needsPresident: true,
  status: {
    isPending: false,
    isError: false,
    data: undefined as
      { eligible: boolean; next_role_name: string | null } | undefined,
  },
  enabledWith: undefined as boolean | undefined,
  mutateAsync: vi.fn(),
}));

vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({
    data: { needs_president: state.needsPresident },
  }),
}));
vi.mock("./use-roles", () => ({
  usePresidencyClaimStatus: (options?: { enabled?: boolean }) => {
    state.enabledWith = options?.enabled;
    return state.status;
  },
  useClaimPresidency: () => ({
    mutateAsync: state.mutateAsync,
    isPending: false,
  }),
}));

import { usePresidencyClaim } from "./presidency-claim";

beforeEach(() => {
  state.needsPresident = true;
  state.status = {
    isPending: false,
    isError: false,
    data: { eligible: true, next_role_name: "Vice President" },
  };
  state.mutateAsync.mockReset();
});

describe("usePresidencyClaim", () => {
  it("asks nothing and offers nothing while the presidency is held", () => {
    state.needsPresident = false;
    const { result } = renderHook(() => usePresidencyClaim());
    expect(state.enabledWith).toBe(false);
    expect(result.current.eligible).toBe(false);
    expect(result.current.line).toBeNull();
  });

  it("offers the claim to the next officer, naming their role", () => {
    const { result } = renderHook(() => usePresidencyClaim());
    expect(state.enabledWith).toBe(true);
    expect(result.current.eligible).toBe(true);
    expect(result.current.line).toBe(
      PRESIDENCY_CLAIM_WORDS.eligibleAs("Vice President"),
    );
  });

  it("never offers it on a failed read, and says the read failed", () => {
    state.status = {
      isPending: false,
      isError: true,
      data: { eligible: true, next_role_name: "Vice President" },
    };
    const { result } = renderHook(() => usePresidencyClaim());
    expect(result.current.eligible).toBe(false);
    expect(result.current.line).toBe(PRESIDENCY_CLAIM_WORDS.checkFailed);
  });

  it("tells a won claim, and a lost one in today's words", async () => {
    const { result } = renderHook(() => usePresidencyClaim());
    state.mutateAsync.mockResolvedValueOnce({});
    let outcome: Awaited<ReturnType<typeof result.current.claim>> | undefined;
    await act(async () => {
      outcome = await result.current.claim();
    });
    expect(outcome).toEqual({ ok: true, line: PRESIDENCY_CLAIM_WORDS.claimed });

    // The API's 409 when someone else claimed it first.
    state.mutateAsync.mockRejectedValueOnce({
      status: 409,
      message:
        "This chapter no longer needs a new President — someone else already claimed it",
    });
    await act(async () => {
      outcome = await result.current.claim();
    });
    expect(outcome).toEqual({
      ok: false,
      line: "Couldn't claim presidency. Someone already claimed the presidency.",
    });

    // The API's 403 when the claimer's role is no longer the eligible one.
    state.mutateAsync.mockRejectedValueOnce({
      status: 403,
      message: "Only the next eligible officer can claim the presidency",
    });
    await act(async () => {
      outcome = await result.current.claim();
    });
    expect(outcome).toEqual({
      ok: false,
      line: "Couldn't claim presidency. Your role can't do this. Ask an officer if you need it.",
    });
  });
});
