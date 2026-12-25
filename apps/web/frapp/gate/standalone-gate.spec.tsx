import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

/**
 * The pages outside the shell (#7695, #6560): signed in, the account's
 * root; signed out, an invite's house draws with nothing of an account.
 */
const state = vi.hoisted(() => ({
  session: null as unknown,
  /** What the gate does when the session changes. */
  changed: null as ((event: string, session: unknown) => void) | null,
  unsubscribe: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: state.session } }),
      onAuthStateChange: (changed: typeof state.changed) => {
        state.changed = changed;
        return { data: { subscription: { unsubscribe: state.unsubscribe } } };
      },
    },
  }),
}));
vi.mock("../root/frapp-root", () => ({
  FrappRoot: ({
    account = true,
    children,
  }: {
    account?: boolean;
    children: ReactNode;
  }) => <div data-account={String(account)}>{children}</div>,
}));

const { StandaloneGate } = await import("./standalone-gate");

afterEach(cleanup);

describe("StandaloneGate", () => {
  // Or its page is reloaded as one whose app never came (`useStarted`).
  it("says it runs before it knows who is signed in", () => {
    window.__frappStarted = vi.fn();
    render(<StandaloneGate>page</StandaloneGate>);
    expect(window.__frappStarted).toHaveBeenCalledTimes(1);
    delete window.__frappStarted;
  });

  it("draws a signed-out visit with no account read", async () => {
    state.session = null;
    render(<StandaloneGate>page</StandaloneGate>);
    expect(await screen.findByText("page")).toBeInTheDocument();
    expect(document.querySelector('[data-account="false"]')).not.toBeNull();
  });

  it("draws a signed-in visit under the account's root", async () => {
    state.session = { user: { id: "u1" } };
    render(<StandaloneGate>page</StandaloneGate>);
    expect(await screen.findByText("page")).toBeInTheDocument();
    expect(document.querySelector('[data-account="true"]')).not.toBeNull();
  });

  it("takes the account up when a code signs the page in, and keeps what's on it", async () => {
    state.session = null;
    const { unmount } = render(
      <StandaloneGate>
        <input aria-label="Typed" />
      </StandaloneGate>,
    );
    const typed = await screen.findByLabelText("Typed");
    act(() => state.changed!("SIGNED_IN", { user: { id: "u1" } }));
    expect(document.querySelector('[data-account="true"]')).not.toBeNull();
    expect(screen.getByLabelText("Typed")).toBe(typed);
    unmount();
    expect(state.unsubscribe).toHaveBeenCalled();
  });
});
