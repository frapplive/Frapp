import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

/**
 * The pages outside the shell (#7695, #6560): signed in, the account's
 * root; signed out, an invite's house draws with nothing of an account.
 */
const state = vi.hoisted(() => ({ session: null as unknown }));

vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: state.session } }),
    },
  }),
}));
vi.mock("../root/frapp-root", () => ({
  FrappRoot: ({ account = true, children }: { account?: boolean; children: ReactNode }) => (
    <div data-account={String(account)}>{children}</div>
  ),
}));

const { StandaloneGate } = await import("./standalone-gate");

afterEach(cleanup);

describe("StandaloneGate", () => {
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
});
