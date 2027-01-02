import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ linkIdentity: vi.fn(), toast: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: { linkIdentity: state.linkIdentity },
  }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));

import { useLinkSignIn, useLinkSignInReturn } from "./use-link-sign-in";

const at = (address: string) => window.history.replaceState(null, "", address);

beforeEach(() => {
  vi.resetAllMocks();
  state.linkIdentity.mockResolvedValue({ error: null });
});
afterEach(() => at("/"));

describe("linking a sign-in method", () => {
  it("comes back to the page it was pressed on (#6598)", async () => {
    at("/documents?folder=f-dues&file=d-1");
    const { result } = renderHook(() => useLinkSignIn());

    await act(() => result.current.link("google"));

    const [{ options }] = state.linkIdentity.mock.calls[0]!;
    const back = new URL(options.redirectTo);
    expect(back.pathname).toBe("/auth/callback");
    expect(back.searchParams.get("intent")).toBe("link");
    expect(back.searchParams.get("next")).toBe(
      "/documents?folder=f-dues&file=d-1&linking=google",
    );
  });

  it("says there how it ended, once, and leaves the address as it was", () => {
    at("/documents?file=d-1&linking=google");
    renderHook(() => useLinkSignInReturn());
    renderHook(() => useLinkSignInReturn());

    expect(state.toast).toHaveBeenCalledOnce();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Google linked" }),
    );
    expect(window.location.search).toBe("?file=d-1");

    at("/documents?file=d-1&linking=google&linkError=exchange_failed");
    renderHook(() => useLinkSignInReturn());
    expect(state.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        line: expect.stringMatching(/^Couldn't link Google\. /),
      }),
    );
  });
});
