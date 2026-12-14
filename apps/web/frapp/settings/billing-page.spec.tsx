import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Invoice = {
  id: string;
  user_id: string;
  title: string;
  amount: number;
  status: "DRAFT" | "OPEN" | "PAID" | "VOID";
  due_date: string;
  created_at: string;
};

const state = vi.hoisted(() => ({
  chapter: {
    data: { subscription_status: "active", past_due_since: null } as
      | { subscription_status?: string; past_due_since?: string | null }
      | undefined,
    isPending: false,
    isError: false,
    fetchStatus: "idle",
    isFetching: false,
    refetch: vi.fn(),
  },
  billing: {
    data: { stripe_customer_id: "cus_1" } as
      | { stripe_customer_id?: string | null; subscription_status?: string }
      | undefined,
    isPending: false,
    isSuccess: true,
    isError: false,
    fetchStatus: "idle",
    isFetching: false,
    refetch: vi.fn(),
  },
  permissions: ["billing:view", "billing:manage"] as string[] | undefined,
  email: "treasurer@example.test" as string | undefined,
  invoices: undefined as Invoice[] | undefined,
  invoicesError: false,
  overdue: [] as { id: string }[],
  checkout: vi.fn(),
  portal: vi.fn(),
  transition: vi.fn(),
  create: vi.fn(),
  stripeReady: false,
  offline: false,
  hold: null as string | null,
  betaOff: ["dues"] as string[],
  // The address's query, as `useSearchParams` reads it.
  search: "",
  invalidate: vi.fn(),
  replace: vi.fn(),
  goWithinPage: vi.fn(() => true),
}));
const toast = vi.hoisted(() => vi.fn());

// Dues draws on its own spec (`billing-dues.spec.tsx`).
vi.mock("./billing-dues", () => ({ BillingDues: () => null }));
// Export's menu, reduced to one entry that hands over the rows it would write.
const exported = vi.hoisted(() => vi.fn());
vi.mock("../chat/export-entries", () => ({
  exportEntries: (_prefix: string, rowsOf: () => Record<string, string>[]) => [
    { label: "CSV", onSelect: () => exported(rowsOf()) },
  ],
}));
vi.mock("../ui/toast", () => ({ toast }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.search),
  usePathname: () => "/settings/chapter/billing",
  useRouter: () => ({ replace: state.replace }),
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: state.invalidate }),
}));
vi.mock("@/lib/address/address", () => ({
  goWithinPage: state.goWithinPage,
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@repo/validation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/validation")>()),
  isBetaOffModule: (key: string) => state.betaOff.includes(key),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapters")>()),
  useCurrentChapter: () => state.chapter,
}));
vi.mock("@repo/hooks/use-billing", () => ({
  useBillingStatus: () => state.billing,
  useCreateCheckout: () => ({ mutateAsync: state.checkout, isPending: false }),
  useCreatePortal: () => ({ mutateAsync: state.portal, isPending: false }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () =>
    state.permissions
      ? { data: { permissions: state.permissions }, isSuccess: true }
      : { data: undefined, isSuccess: false },
  useCurrentUser: () => ({ data: { id: "u1", email: state.email } }),
}));
vi.mock("@repo/hooks/use-invoices", () => ({
  useInvoices: () => ({
    data: state.invoices,
    isSuccess: state.invoices !== undefined,
    isError: state.invoicesError,
    error: state.invoicesError ? new Error("boom") : null,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useOverdueInvoices: () => ({
    data: state.overdue,
    isSuccess: true,
    isError: false,
    isPending: false,
    fetchStatus: "idle",
  }),
  useTransitionInvoiceStatus: () => ({
    mutateAsync: state.transition,
    isPending: false,
  }),
  useCreateInvoice: () => ({ mutateAsync: state.create, isPending: false }),
}));
vi.mock("@/lib/stripe", () => ({
  isStripeConfigured: () => state.stripeReady,
  getStripe: () => null,
}));
// Stripe's card form is its own module's to prove (`pay-invoice.spec.tsx`).
vi.mock("./pay-invoice", () => ({
  PayInvoiceDialog: ({ invoice }: { invoice: { title: string } | null }) =>
    invoice ? <p>Paying {invoice.title}</p> : null,
}));
vi.mock("@repo/hooks/use-members", () => ({
  useMembers: () => ({
    data: [{ user_id: "u2", display_name: "Sam Rivera" }],
  }),
}));

import {
  ACTIVATION_POLL_ATTEMPTS,
  ACTIVATION_POLL_INTERVAL_MS,
} from "@repo/hooks/checkout-return";
import { BillingPage } from "./billing-page";

const FALL: Invoice = {
  id: "i1",
  user_id: "u2",
  title: "Fall dues",
  amount: 15000,
  status: "OPEN",
  due_date: "2026-12-01",
  created_at: "2026-11-01T00:00:00Z",
};
const DRAFT: Invoice = {
  ...FALL,
  id: "i2",
  title: "Formal",
  status: "DRAFT",
  created_at: "2026-10-01T00:00:00Z",
};

const setStatus = (status: string | undefined) => {
  state.chapter.data = { subscription_status: status, past_due_since: null };
};

/** Settings › Chapter › Plan and billing in the new look (3F10, #7452). */
describe("Plan and billing", () => {
  beforeEach(() => {
    setStatus("active");
    state.chapter.isPending = false;
    state.chapter.isError = false;
    state.billing.data = { stripe_customer_id: "cus_1" };
    state.billing.isPending = false;
    state.billing.isSuccess = true;
    state.billing.isError = false;
    state.billing.fetchStatus = "idle";
    state.permissions = ["billing:view", "billing:manage"];
    state.email = "treasurer@example.test";
    state.invoices = undefined;
    state.invoicesError = false;
    state.overdue = [];
    state.offline = false;
    state.hold = null;
    state.stripeReady = false;
    state.betaOff = ["dues"];
    state.search = "";
    for (const fn of [
      state.invalidate,
      state.replace,
      state.goWithinPage,
      state.checkout,
      state.portal,
      state.transition,
      state.create,
      toast,
      state.chapter.refetch,
      state.billing.refetch,
    ])
      fn.mockReset();
  });

  it("names the plan with its status, under the heading Search lands on", () => {
    const { container } = render(<BillingPage />);
    expect(container.querySelector("#plan-panel-heading")).toHaveTextContent(
      "Pro",
    );
    expect(container.querySelector("#plan-cancel-or-close")).not.toBeNull();
    expect(screen.getAllByText(/^Active$/).length).toBeGreaterThan(0);
    expect(
      screen.getByRole("button", { name: "Manage in Stripe" }),
    ).toBeInTheDocument();
  });

  it("holds the plan's shape while neither read has answered", () => {
    state.chapter.data = undefined;
    state.chapter.isPending = true;
    state.chapter.fetchStatus = "fetching";
    state.billing.data = undefined;
    state.billing.isPending = true;
    state.billing.isSuccess = false;
    state.billing.fetchStatus = "fetching";
    render(<BillingPage />);
    expect(screen.getByLabelText("Loading the plan")).toBeInTheDocument();
    state.chapter.fetchStatus = "idle";
  });

  it("offers a retry when both reads failed", async () => {
    state.chapter.data = undefined;
    state.chapter.isError = true;
    state.billing.data = undefined;
    state.billing.isSuccess = false;
    state.billing.isError = true;
    render(<BillingPage />);
    expect(screen.getByText("The plan didn't load")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.chapter.refetch).toHaveBeenCalled();
    expect(state.billing.refetch).toHaveBeenCalled();
  });

  it("never offers checkout to a past-due chapter, and banners the lapse", () => {
    setStatus("past_due");
    render(<BillingPage />);
    expect(
      screen.getByText(/subscription is past due\. Write actions stay blocked/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Update payment method" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /checkout/i })).toBeNull();
  });

  it("sends today's checkout request to a canceled chapter", async () => {
    setStatus("canceled");
    state.checkout.mockResolvedValue({ url: "https://stripe.test/c" });
    const assign = vi.fn();
    vi.stubGlobal("location", {
      ...window.location,
      assign,
      origin: "https://app.test",
    });
    render(<BillingPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Restart subscription" }),
    );
    expect(state.checkout).toHaveBeenCalledWith({
      customer_email: "treasurer@example.test",
      success_url: "https://app.test/settings?tab=billing&checkout=success",
      cancel_url: "https://app.test/settings?tab=billing&checkout=cancelled",
    });
    expect(assign).toHaveBeenCalledWith("https://stripe.test/c");
    vi.unstubAllGlobals();
  });

  it("says why checkout failed, and moves nothing", async () => {
    setStatus("incomplete");
    state.checkout.mockRejectedValue(new Error("nope"));
    render(<BillingPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Complete checkout" }),
    );
    expect(toast).toHaveBeenCalledWith({
      line: expect.stringMatching(/^Couldn't start checkout\./),
    });
    expect(screen.getAllByText(/^Incomplete$/).length).toBeGreaterThan(0);
  });

  it("holds the Stripe action offline", () => {
    state.offline = true;
    render(<BillingPage />);
    expect(
      screen.getByRole("button", { name: "Manage in Stripe" }),
    ).toHaveAttribute("aria-describedby");
    expect(state.portal).not.toHaveBeenCalled();
  });

  it("tells a viewer without billing:manage to ask an officer, and invents no errand", () => {
    state.permissions = ["billing:view"];
    setStatus("past_due");
    const { unmount } = render(<BillingPage />);
    expect(
      screen.getByText("Ask an officer to update the payment method."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /payment/ })).toBeNull();
    unmount();
    setStatus("active");
    render(<BillingPage />);
    expect(screen.queryByText(/Ask an officer/)).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Manage in Stripe" }),
    ).toBeNull();
  });

  it("drops Manage in Stripe for a chapter Frapp turned on, and says so", () => {
    state.billing.data = { stripe_customer_id: null };
    render(<BillingPage />);
    expect(
      screen.queryByRole("button", { name: "Manage in Stripe" }),
    ).toBeNull();
    expect(screen.getByText(/Turned on by Frapp/)).toBeInTheDocument();
    expect(screen.getByText(/nothing to cancel in Stripe/)).toBeInTheDocument();
  });

  it("offers a retry on a failed Stripe read only to a billing:view holder", () => {
    state.billing.data = undefined;
    state.billing.isSuccess = false;
    state.billing.isError = true;
    const { unmount } = render(<BillingPage />);
    expect(
      screen.getByText("Couldn't load this chapter's Stripe details."),
    ).toBeInTheDocument();
    unmount();
    state.permissions = [];
    render(<BillingPage />);
    expect(screen.queryByText(/Stripe details/)).toBeNull();
  });

  it("opens the plan table and comes back", async () => {
    render(<BillingPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "What your plan includes" }),
    );
    const table = screen.getByRole("region", {
      name: "What your plan includes",
    });
    expect(within(table).getByText("Events")).toBeInTheDocument();
    expect(within(table).queryByText("Dues")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Plan and billing" }),
    );
    expect(screen.getByText("Cancel or close")).toBeInTheDocument();
  });

  it("has no invoices row or list while dues is beta-off", () => {
    render(<BillingPage view="invoices" />);
    expect(screen.queryByText("Member invoices")).toBeNull();
    expect(screen.getByText("Cancel or close")).toBeInTheDocument();
  });

  describe("while dues is on", () => {
    beforeEach(() => {
      state.betaOff = [];
    });

    it("counts open invoices only once the read answers", () => {
      const { unmount } = render(<BillingPage />);
      expect(screen.getByText("Member invoices")).toBeInTheDocument();
      expect(screen.queryByText(/open$/)).toBeNull();
      unmount();
      state.invoices = [FALL, DRAFT];
      render(<BillingPage />);
      expect(screen.getByText("1 open")).toBeInTheDocument();
    });

    it("lists invoices with member names, and an officer's moves send today's request", async () => {
      state.invoices = [FALL, DRAFT];
      state.overdue = [{ id: "i1" }];
      state.transition.mockResolvedValue({});
      render(<BillingPage view="invoices" />);
      expect(
        screen.getByText("1 open · 1 overdue · 0 paid"),
      ).toBeInTheDocument();
      expect(screen.getByText(/^1 invoice past due/)).toBeInTheDocument();
      expect(screen.getAllByText(/Sam Rivera/).length).toBe(2);
      expect(screen.getAllByText("$150.00")).toHaveLength(2);
      // No loose buttons on the row: the moves are its ⋯ (#7900).
      expect(screen.queryByRole("button", { name: "Mark paid" })).toBeNull();
      await userEvent.click(
        screen.getByRole("button", { name: "More for Fall dues" }),
      );
      const items = screen
        .getAllByRole("menuitem")
        .map((item) => item.textContent);
      expect(items).toEqual(["Mark paid", "Void"]);
      await userEvent.click(screen.getByRole("menuitem", { name: "Mark paid" }));
      expect(state.transition).toHaveBeenCalledWith({
        id: "i1",
        body: { status: "PAID" },
      });
      expect(toast).toHaveBeenCalledWith({
        line: "Invoice updated. Fall dues → PAID.",
      });
      // Today's page is no longer a stop on the way (#7900).
      expect(screen.queryByText(/today's billing page/)).toBeNull();
    });

    it("sends a draft from its menu, and asks before voiding", async () => {
      state.invoices = [FALL, { ...DRAFT, title: "Spring dues" }];
      state.transition.mockResolvedValue({});
      render(<BillingPage view="invoices" />);
      await userEvent.click(
        screen.getByRole("button", { name: "More for Spring dues" }),
      );
      await userEvent.click(screen.getByRole("menuitem", { name: "Send" }));
      expect(state.transition).toHaveBeenCalledWith({
        id: "i2",
        body: { status: "OPEN" },
      });
      await userEvent.click(
        screen.getByRole("button", { name: "More for Fall dues" }),
      );
      await userEvent.click(screen.getByRole("menuitem", { name: "Void" }));
      const asking = screen.getByRole("dialog", { name: "Void Fall dues?" });
      expect(state.transition).toHaveBeenCalledTimes(1);
      await userEvent.click(
        within(asking).getByRole("button", { name: "Void" }),
      );
      expect(state.transition).toHaveBeenLastCalledWith({
        id: "i1",
        body: { status: "VOID" },
      });
    });

    it("exports the invoices shown, not the whole list", async () => {
      state.invoices = [FALL, DRAFT];
      exported.mockReset();
      render(<BillingPage view="invoices" />);
      await userEvent.type(
        screen.getByLabelText("Search invoices or members"),
        "Formal",
      );
      await userEvent.click(screen.getByRole("button", { name: "Export" }));
      await userEvent.click(screen.getByRole("menuitem", { name: "CSV" }));
      expect(exported).toHaveBeenCalledTimes(1);
      const rows = exported.mock.calls[0]![0] as { Title: string }[];
      expect(rows.map((row) => row.Title)).toEqual(["Formal"]);
    });

    it("offers a reader no moves and no New invoice", () => {
      state.permissions = ["billing:view"];
      state.invoices = [FALL, DRAFT];
      render(<BillingPage view="invoices" />);
      expect(screen.queryByRole("button", { name: /More for/ })).toBeNull();
      expect(screen.queryByRole("button", { name: "New invoice" })).toBeNull();
      expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
    });

    it("offers Pay on your own open invoice only, where Stripe is set up", async () => {
      state.invoices = [FALL, { ...FALL, id: "i3", user_id: "u1", title: "My dues" }];
      const { unmount } = render(<BillingPage view="invoices" />);
      expect(screen.queryByRole("button", { name: "Pay" })).toBeNull();
      unmount();
      state.stripeReady = true;
      render(<BillingPage view="invoices" />);
      const pay = screen.getAllByRole("button", { name: "Pay" });
      expect(pay).toHaveLength(1);
      await userEvent.click(pay[0]!);
      expect(screen.getByText("Paying My dues")).toBeInTheDocument();
    });

    it("drafts a new invoice with today's request, greyed until it is complete", async () => {
      state.invoices = [];
      state.create.mockResolvedValue({});
      render(<BillingPage view="invoices" />);
      await userEvent.click(screen.getByRole("button", { name: "New invoice" }));
      const dialog = screen.getByRole("dialog", { name: "New invoice" });
      const submit = within(dialog).getByRole("button", {
        name: "Create draft",
      });
      expect(submit).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(within(dialog).getByRole("button", { name: /Member/ }));
      await userEvent.click(
        await screen.findByRole("option", { name: "Sam Rivera" }),
      );
      await userEvent.type(within(dialog).getByLabelText("Title"), "Fall dues");
      await userEvent.type(
        within(dialog).getByLabelText("Amount (USD)"),
        "150.5",
      );
      // Still greyed without a due day, and nothing sent.
      expect(submit).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(submit);
      expect(state.create).not.toHaveBeenCalled();
      // Pick a day from the month the field opens on.
      await userEvent.click(
        within(dialog).getByRole("button", { name: /Due date/ }),
      );
      await userEvent.click(screen.getAllByRole("gridcell")[17]!);
      expect(submit).not.toHaveAttribute("aria-disabled", "true");
      await userEvent.click(submit);
      expect(state.create).toHaveBeenCalledTimes(1);
      expect(state.create).toHaveBeenCalledWith({
        user_id: "u2",
        title: "Fall dues",
        description: undefined,
        amount: 15050,
        due_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      });
      // Drafted: the dialog closes.
      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: "New invoice" })).toBeNull(),
      );
    });

    it("holds the moves while the subscription can't take a paid write", async () => {
      state.invoices = [DRAFT];
      state.hold = "Offline";
      render(<BillingPage view="invoices" />);
      expect(
        screen.getByRole("button", { name: "New invoice" }),
      ).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(
        screen.getByRole("button", { name: `More for ${DRAFT.title}` }),
      );
      expect(screen.getByRole("menuitem", { name: /Send/ })).toHaveAttribute(
        "data-disabled",
      );
    });

    it("says when the list failed, is empty, or matches nothing", async () => {
      state.invoicesError = true;
      const { unmount } = render(<BillingPage view="invoices" />);
      expect(screen.getByText("Couldn't load invoices")).toBeInTheDocument();
      unmount();
      state.invoicesError = false;
      state.invoices = [];
      const second = render(<BillingPage view="invoices" />);
      expect(screen.getByText("No invoices yet.")).toBeInTheDocument();
      second.unmount();
      state.invoices = [FALL];
      render(<BillingPage view="invoices" />);
      await userEvent.click(screen.getByRole("button", { name: "Paid" }));
      expect(
        screen.getByText("No invoices match these filters."),
      ).toBeInTheDocument();
    });
  });

  // Stripe's return (#860, in the new Settings by #7713): today's wait.
  describe("Stripe's return", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("waits on the webhook after a checkout, polling until the chapter is active", () => {
      vi.useFakeTimers();
      setStatus("incomplete");
      state.search = "checkout=success";
      const { rerender } = render(<BillingPage />);
      expect(screen.getByRole("status")).toHaveTextContent(
        "Payment received, activating your chapter",
      );
      // No second checkout while Stripe confirms the first.
      expect(
        screen.queryByRole("button", { name: "Complete checkout" }),
      ).toBeNull();
      act(() => {
        vi.advanceTimersByTime(ACTIVATION_POLL_INTERVAL_MS);
      });
      expect(state.invalidate).toHaveBeenCalledWith({ queryKey: ["chapters"] });
      expect(state.invalidate).toHaveBeenCalledWith({ queryKey: ["billing"] });
      setStatus("active");
      rerender(<BillingPage />);
      expect(screen.getByText("Payment cleared")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Manage in Stripe" }),
      ).toBeInTheDocument();
    });

    it("says Stripe hasn't confirmed once the poll runs out, and offers no checkout", () => {
      vi.useFakeTimers();
      setStatus("incomplete");
      state.search = "checkout=success";
      render(<BillingPage />);
      for (let i = 0; i < ACTIVATION_POLL_ATTEMPTS; i += 1) {
        act(() => {
          vi.advanceTimersByTime(ACTIVATION_POLL_INTERVAL_MS);
        });
      }
      expect(
        screen.getByText(/Stripe hasn't confirmed yet/),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Complete checkout" }),
      ).toBeNull();
      fireEvent.click(
        screen.getByRole("button", { name: "I haven't paid yet" }),
      );
      expect(state.goWithinPage).toHaveBeenCalledWith(
        "/settings/chapter/billing",
        "replace",
      );
    });

    it("shows no wait for a stale success while the chapter is already active", () => {
      state.search = "checkout=success";
      render(<BillingPage />);
      expect(screen.queryByText(/activating your chapter/)).toBeNull();
      expect(state.invalidate).not.toHaveBeenCalled();
    });

    it("says a Portal return cleared only after this visit showed the wait", () => {
      state.search = "checkout=returned";
      const { unmount } = render(<BillingPage />);
      expect(screen.queryByText("Payment cleared")).toBeNull();
      unmount();
      setStatus("past_due");
      const { rerender } = render(<BillingPage />);
      expect(screen.getByRole("status")).toHaveTextContent(
        "Checking Stripe for your update",
      );
      setStatus("active");
      rerender(<BillingPage />);
      expect(screen.getByText("Payment cleared")).toBeInTheDocument();
    });

    it("says a cancelled checkout charged nothing", () => {
      setStatus("incomplete");
      state.search = "checkout=cancelled";
      render(<BillingPage />);
      expect(
        screen.getByText(
          "Your last checkout was cancelled. No charge was made.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Complete checkout" }),
      ).toBeInTheDocument();
    });
  });
});
