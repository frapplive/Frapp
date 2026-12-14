import { render, screen } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { chapterSubscription } from "@/tests/chapter-subscription";

/**
 * The route body: what it puts on the screen, and what it refuses to.
 *
 * The three blocks below are the whole of this lane's acceptance for the page
 * itself — the chrome that was deleted, the one banner `4d` allows, and the
 * offline path `#1621` established. The children have their own files; they
 * are stubbed here so a failure lands on the page rather than on whichever of
 * them happened to change.
 */

const currentUserQuery: {
  isPending: boolean;
  isError: boolean;
  fetchStatus: "fetching" | "paused" | "idle";
  data: unknown;
  refetch: () => void;
} = {
  isPending: false,
  isError: false,
  fetchStatus: "idle",
  data: { id: "u-1" },
  refetch: vi.fn(),
};

const billingStatusQuery: {
  isPending: boolean;
  isSuccess: boolean;
  fetchStatus: "fetching" | "paused" | "idle";
  data: unknown;
} = {
  isPending: false,
  isSuccess: true,
  fetchStatus: "idle",
  data: { stripe_customer_id: "cus_1" },
};

const { mockCurrentChapter, networkState } = vi.hoisted(() => ({
  mockCurrentChapter: vi.fn(),
  networkState: { isOffline: false },
}));

vi.mock("@repo/hooks", () => ({
  useCurrentChapter: () => mockCurrentChapter(),
  useCurrentUser: () => currentUserQuery,
  useBillingStatus: () => billingStatusQuery,
}));

vi.mock("@/lib/stores/chapter-store", () => ({
  useChapterStore: (selector: (s: { activeChapterId: string }) => unknown) =>
    selector({ activeChapterId: "chap-1" }),
}));

vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => networkState,
}));

// Each child owns its own queries and gates and is covered by its own spec.
vi.mock("@/components/billing/plan-panel", () => ({
  PlanPanel: () => <div data-testid="plan-panel" />,
}));
vi.mock("@/components/billing/plan-matrix", () => ({
  PlanMatrix: () => <div data-testid="plan-matrix" />,
  planMatrixTitle: (onPaidPlan: boolean) =>
    onPaidPlan ? "What your plan includes" : "What the subscription unlocks",
  planMatrixModuleCount: () => 12,
}));

const { PlanAndBilling: BillingPage } = await import("./plan-and-billing");

const chapter = chapterSubscription(mockCurrentChapter);

beforeEach(() => {
  vi.clearAllMocks();
  networkState.isOffline = false;
  currentUserQuery.isPending = false;
  currentUserQuery.fetchStatus = "idle";
  currentUserQuery.data = { id: "u-1" };
  billingStatusQuery.isPending = false;
  billingStatusQuery.isSuccess = true;
  billingStatusQuery.fetchStatus = "idle";
  billingStatusQuery.data = { stripe_customer_id: "cus_1" };
  chapter.active();
});

describe("the route is flush on the shell", () => {
  it("leaves the route's h1 to the top bar, on every path", () => {
    // The title lives in the top bar (`top-bar.tsx`), which the shell renders
    // around every path, offline included. A page h1 would be a second one.
    render(<BillingPage />);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("draws no h1 on the offline path either", () => {
    networkState.isOffline = true;
    currentUserQuery.data = undefined;
    currentUserQuery.isPending = true;
    currentUserQuery.fetchStatus = "paused";
    render(<BillingPage />);

    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("carries none of the narration the cards used to wrap", () => {
    render(<BillingPage />);

    for (const narration of [
      /monitor chapter billing health/i,
      /subscription status/i,
      /showing preview billing data/i,
      /sign in to load live chapter/i,
      // `4d`'s own sub-line, which the page never drew.
      /members never see this page/i,
    ]) {
      expect(screen.queryByText(narration)).not.toBeInTheDocument();
    }
  });
});

/*
 * The settings-row shape (#6031): a title, the plan as one row, then a row for
 * the plan table, opening a page of its own with a way back. No pricing,
 * legal or plan wording changed. Member invoices were taken out with dues's
 * front end (#7928).
 */
describe("the page in rows", () => {
  it("titles itself, then the plan, then the table's row, and no invoices", () => {
    render(<BillingPage />);

    expect(
      screen.getByRole("heading", { level: 2, name: "Plan and billing" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("plan-panel")).toBeInTheDocument();
    // The table isn't on the page itself.
    expect(screen.queryByTestId("plan-matrix")).toBeNull();

    const table = screen.getByRole("link", { name: /What your plan includes/ });
    expect(table).toHaveAttribute("href", "/settings?tab=billing&page=plan");
    expect(table).toHaveTextContent("12 modules");
    expect(screen.queryByRole("link", { name: /Member invoices/ })).toBeNull();
  });

  it("names the table for a chapter off a paid plan as the page always did", () => {
    chapter.incomplete();
    render(<BillingPage />);
    expect(
      screen.getByRole("link", { name: /What the subscription unlocks/ }),
    ).toBeInTheDocument();
  });

  it("opens the plan table as its own page, with a way back", () => {
    render(<BillingPage page="plan" />);

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "What your plan includes",
      }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("plan-matrix")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Plan and billing" }),
    ).toHaveAttribute("href", "/settings?tab=billing");
    expect(screen.queryByTestId("plan-panel")).toBeNull();
  });

  it("draws the page itself for a page it doesn't have, invoices included", () => {
    for (const page of ["nope", "invoices"]) {
      const { unmount } = render(<BillingPage page={page} />);
      expect(
        screen.getByRole("heading", { level: 2, name: "Plan and billing" }),
      ).toBeInTheDocument();
      unmount();
    }
  });
});

describe("the lapse banner, this page only (4d note 4)", () => {
  const LAPSE = /past due|read-only/i;

  it("says nothing at all while the subscription is healthy", () => {
    render(<BillingPage />);
    expect(screen.queryByText(LAPSE)).not.toBeInTheDocument();
  });

  it("adds one line when the chapter is past due", () => {
    chapter.pastDue();
    render(<BillingPage />);

    const banner = screen.getByText(/past due/i);
    expect(banner.className).toContain("border-destructive");
  });

  it("adds one line when the chapter is canceled", () => {
    // A generalisation of the note rather than a departure from it: `4d`
    // models two states and the product has four, and the rule it is really
    // stating is "the destructive state gets a banner".
    chapter.canceled();
    render(<BillingPage />);

    expect(screen.getByText(/read-only/i)).toBeInTheDocument();
  });

  it("is not a live region, because it never announces a change", () => {
    // Durable page content that is simply present whenever the chapter is
    // lapsed. Marking it `role="status"` queued a third polite announcement
    // on arrival, for a sentence sitting directly under the heading.
    chapter.pastDue();
    render(<BillingPage />);

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("stays quiet for a chapter that never started", () => {
    // `incomplete` takes the warning kind, not destructive: a chapter that
    // never subscribed has not lapsed, and its whole story is the plan
    // panel's checkout button.
    chapter.incomplete();
    render(<BillingPage />);

    expect(screen.queryByText(LAPSE)).not.toBeInTheDocument();
  });

  it("stays quiet when the status is unresolved", () => {
    // A blocked explanation from `null` asserts a reason nothing proved.
    chapter.loading();
    render(<BillingPage />);
    expect(screen.queryByText(LAPSE)).not.toBeInTheDocument();

    chapter.unreadable();
    render(<BillingPage />);
    expect(screen.queryByText(LAPSE)).not.toBeInTheDocument();
  });
});

describe("the offline path (#1621)", () => {
  it("keeps rendering the page when the reads are cached", () => {
    networkState.isOffline = true;
    render(<BillingPage />);

    expect(screen.getByTestId("plan-panel")).toBeInTheDocument();
    expect(screen.queryByText(/unavailable offline/i)).not.toBeInTheDocument();
  });

  it("shows the offline screen when the caller's identity is uncached", () => {
    // Checkout sends the caller's email (`plan-panel.tsx`), so without the
    // caller the plan's one action can't be taken.
    networkState.isOffline = true;
    currentUserQuery.data = undefined;
    currentUserQuery.isPending = true;
    currentUserQuery.fetchStatus = "paused";
    render(<BillingPage />);

    expect(screen.getByText(/unavailable offline/i)).toBeInTheDocument();
  });

  it("does not gate the page on the permission-scoped billing read", () => {
    // `BillingController` is class-level `@RequirePermissions(billing:view)`,
    // which most members do not hold. Conjoining it would fire the offline
    // screen for members who hold no billing read at all, so it is not among
    // this page's offline gate.
    networkState.isOffline = true;
    billingStatusQuery.isPending = true;
    billingStatusQuery.isSuccess = false;
    billingStatusQuery.fetchStatus = "paused";
    billingStatusQuery.data = undefined;
    render(<BillingPage />);

    expect(screen.getByTestId("plan-panel")).toBeInTheDocument();
  });
});

describe("Cancel or close, which replaced Danger zone (#3827)", () => {
  it("points a Stripe customer at Manage in Stripe", () => {
    render(<BillingPage />);
    expect(screen.getByText(/to cancel, open/i)).toBeInTheDocument();
    expect(
      screen.getByText(/to close the chapter for good/i),
    ).toBeInTheDocument();
  });

  it("tells a chapter Frapp turned on that there is nothing in Stripe", () => {
    billingStatusQuery.data = { stripe_customer_id: null };
    render(<BillingPage />);
    expect(
      screen.getByText(/nothing to cancel in stripe/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/to cancel, open/i)).toBeNull();
  });

  it("guesses neither while the billing read is in flight", () => {
    billingStatusQuery.isPending = true;
    billingStatusQuery.isSuccess = false;
    billingStatusQuery.fetchStatus = "fetching";
    billingStatusQuery.data = undefined;
    render(<BillingPage />);
    expect(screen.queryByText(/to cancel, open/i)).toBeNull();
    expect(screen.queryByText(/nothing to cancel in stripe/i)).toBeNull();
  });

  it("has nothing to cancel without a subscription", () => {
    chapter.canceled();
    render(<BillingPage />);
    expect(
      screen.getByText(/there is no subscription to cancel/i),
    ).toBeInTheDocument();
  });
});
