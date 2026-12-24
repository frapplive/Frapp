// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  user: null as { id: string } | null,
  signingOutHere: false,
  tell: (() => undefined) as (event: string) => void,
}));
vi.mock("@/lib/auth/rejected-session", () => ({
  getLiveSessionUser: async () => auth.user,
}));
vi.mock("@/lib/auth/session", () => ({
  signingOutHere: () => auth.signingOutHere,
}));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      onAuthStateChange: (listener: (event: string) => void) => {
        auth.tell = listener;
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
    },
  }),
}));

const { useJoinSession } = await import("./join-session");

async function open() {
  const { result } = renderHook(() => useJoinSession());
  await waitFor(() => expect(result.current.state).not.toBe("checking"));
  return result;
}

describe("useJoinSession, when another tab changes the session", () => {
  beforeEach(() => {
    auth.user = { id: "u1" };
    auth.signingOutHere = false;
  });

  // `/school` names people on a shared office computer, and the tab stays.
  it("drops the account once another tab signs out", async () => {
    const session = await open();
    expect(session.current).toMatchObject({
      state: "signed-in",
      user: auth.user,
    });
    act(() => auth.tell("SIGNED_OUT"));
    expect(session.current).toMatchObject({ state: "signed-out", user: null });
  });

  it("then takes the account another tab signs in", async () => {
    const session = await open();
    act(() => auth.tell("SIGNED_OUT"));
    auth.user = { id: "u2" };
    act(() => auth.tell("SIGNED_IN"));
    await waitFor(() =>
      expect(session.current).toMatchObject({
        state: "signed-in",
        user: { id: "u2" },
      }),
    );
  });

  it("leaves this tab's own sign-out to the button that started it", async () => {
    const session = await open();
    auth.signingOutHere = true;
    act(() => auth.tell("SIGNED_OUT"));
    expect(session.current.state).toBe("signed-in");
  });
});
