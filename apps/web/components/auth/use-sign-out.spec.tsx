import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const signOutCurrentSession = vi.fn();
vi.mock("@/lib/auth/session", () => ({
  signOutCurrentSession: (...args: unknown[]) => signOutCurrentSession(...args),
}));
vi.mock("@/components/backwork/bulk/use-confirm-drop-bulk-uploads", () => ({
  useConfirmDropBulkUploads: () => ({
    confirmDrop: () => Promise.resolve(true),
    confirmDropDialog: null,
  }),
}));

import { useSignOutToSignIn } from "./use-sign-out";

describe("useSignOutToSignIn", () => {
  const assign = vi.fn();
  const original = window.location;

  beforeEach(() => {
    signOutCurrentSession.mockReset().mockResolvedValue(undefined);
    assign.mockReset();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...original, origin: "http://localhost", assign },
    });
  });
  afterEach(() => {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: original,
    });
  });

  it("lands on sign-in, carrying where to come back to", async () => {
    const { result } = renderHook(() => useSignOutToSignIn("/join?token=t"));
    await act(() => result.current.signOut());
    expect(signOutCurrentSession).toHaveBeenCalledWith({ scope: "local" });
    expect(assign).toHaveBeenCalledWith(
      "/sign-in?redirectTo=%2Fjoin%3Ftoken%3Dt",
    );
  });

  it("lands back on the invite card itself for Sign in another way (#5775)", async () => {
    const { result } = renderHook(() =>
      useSignOutToSignIn("/join?token=t", { landOnReturn: true }),
    );
    await act(() => result.current.signOut());
    expect(assign).toHaveBeenCalledWith("/join?token=t");
  });
});
