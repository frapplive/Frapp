import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

/**
 * The pages outside the shell (#7695, #6560): signed in, behind the preview
 * switch; signed out, an invite's house draws with nothing of an account.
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
vi.mock("../preview-gate", () => ({
  PreviewGate: ({ children }: { children: ReactNode }) => (
    <div data-testid="preview-gate">{children}</div>
  ),
}));

const { StandaloneGate } = await import("./standalone-gate");

afterEach(cleanup);

describe("StandaloneGate", () => {
  it("draws a signed-out visit with no account and no switch to read", async () => {
    state.session = null;
    render(<StandaloneGate>page</StandaloneGate>);
    expect(await screen.findByText("page")).toBeInTheDocument();
    expect(screen.queryByTestId("preview-gate")).toBeNull();
    expect(document.querySelector('[data-account="false"]')).not.toBeNull();
  });

  it("puts a signed-in visit behind the preview switch", async () => {
    state.session = { user: { id: "u1" } };
    render(<StandaloneGate>page</StandaloneGate>);
    expect(await screen.findByTestId("preview-gate")).toBeInTheDocument();
    expect(document.querySelector('[data-account="true"]')).not.toBeNull();
  });
});
