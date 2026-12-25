import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { account, passThrough } = vi.hoisted(() => ({
  account: { id: null as string | null },
  passThrough: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/lib/auth/use-auth-user-id", () => ({
  useAuthUserId: () => account.id,
}));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => undefined } },
      }),
    },
  }),
}));
// What it reports and what it draws have specs of their own.
vi.mock("@/lib/providers/observability-identity-provider", () => ({
  ObservabilityIdentityProvider: passThrough,
}));
vi.mock("@/lib/providers/analytics-provider", () => ({
  AnalyticsProvider: passThrough,
}));
vi.mock("@/lib/providers/network-provider", () => ({
  NetworkProvider: passThrough,
}));
vi.mock("../shape", () => ({ ShapeStyle: () => null }));

import {
  choiceByHand,
  heldFoundingChoice,
  holdFoundingChoice,
} from "@repo/hooks/founding";
import { placeInThisTab } from "../start/find/kept-place";
import { FrappRoot } from "./frapp-root";

const PICKED = choiceByHand({
  org: "Kappa Tau Gamma",
  chapter: "",
  school: "Cyprus-Rhodes University",
  archetype: "ifc",
});

describe("the new Frapp's root", () => {
  const page = <FrappRoot>{null}</FrappRoot>;
  afterEach(() => {
    holdFoundingChoice(null);
    placeInThisTab.write(null);
  });

  // Or its page is reloaded as one whose app never came (`useStarted`).
  it("says it runs", () => {
    window.__frappStarted = vi.fn();
    render(page);
    expect(window.__frappStarted).toHaveBeenCalledTimes(1);
    delete window.__frappStarted;
  });

  it.each([
    ["signs out", null],
    ["becomes another account's", "u-rebecca"],
  ])(
    "lets go of the chapter picked to start, and its search, when a tab %s",
    (_, next) => {
      account.id = null;
      const { rerender } = render(page);
      holdFoundingChoice(PICKED);
      placeInThisTab.write({ userId: "u-casey" } as never);
      // Signing in is no change of account.
      account.id = "u-casey";
      rerender(<FrappRoot>{null}</FrappRoot>);
      expect(heldFoundingChoice()).toBe(PICKED);

      account.id = next;
      rerender(<FrappRoot>{null}</FrappRoot>);
      expect(heldFoundingChoice()).toBeNull();
      expect(placeInThisTab.read()).toBeNull();
    },
  );
});
