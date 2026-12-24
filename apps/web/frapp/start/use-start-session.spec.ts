import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Heard = (event: string, session: { user: { id: string } } | null) => void;

const auth = vi.hoisted(() => ({
  who: vi.fn(),
  heard: null as unknown,
  unsubscribe: vi.fn(),
}));
vi.mock("@/lib/auth/rejected-session", () => ({
  getLiveSessionUser: auth.who,
}));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      onAuthStateChange: (heard: Heard) => {
        auth.heard = heard;
        return { data: { subscription: { unsubscribe: auth.unsubscribe } } };
      },
    },
  }),
}));

import { useStartSession } from "./use-start-session";

const CASEY = { id: "u-casey", email: "casey@cru.edu" };
/** The browser's session changed, here or in another tab. */
const changed = (id: string | null) =>
  act(async () =>
    (auth.heard as Heard)("CHANGED", id === null ? null : { user: { id } }),
  );

describe("who is signed in, on a page before the app", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.who.mockReset().mockResolvedValue(CASEY);
  });

  it("is being asked, then whoever Auth says", async () => {
    const { result } = renderHook(useStartSession);
    expect(result.current).toMatchObject({
      state: "checking",
      userId: null,
      asking: true,
    });
    await waitFor(() => expect(result.current.state).toBe("signed-in"));
    expect(result.current).toMatchObject({
      userId: "u-casey",
      email: "casey@cru.edu",
      asking: false,
    });
  });

  it("is nobody only once Auth has said so: one that couldn't be asked is a failure", async () => {
    auth.who.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(useStartSession);
    await waitFor(() => expect(result.current.state).toBe("failed"));
    auth.who.mockResolvedValueOnce(null);
    act(() => result.current.recheck());
    // What was known stays up while it is asked again.
    expect(result.current).toMatchObject({ state: "failed", asking: true });
    await waitFor(() => expect(result.current.state).toBe("signed-out"));
    expect(result.current.asking).toBe(false);
  });

  it("asks Auth again when another tab signs out or changes account, and not for its own", async () => {
    const { result, unmount } = renderHook(useStartSession);
    await waitFor(() => expect(result.current.state).toBe("signed-in"));
    await changed("u-casey");
    expect(auth.who).toHaveBeenCalledTimes(1);

    auth.who.mockResolvedValueOnce(null);
    await changed(null);
    await waitFor(() => expect(result.current.state).toBe("signed-out"));

    auth.who.mockResolvedValueOnce({ id: "u-rebecca", email: "r@cru.edu" });
    await changed("u-rebecca");
    await waitFor(() => expect(result.current.userId).toBe("u-rebecca"));
    unmount();
    expect(auth.unsubscribe).toHaveBeenCalledTimes(3);
  });
});
