import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FreeMonths } from "@repo/hooks/free-months";
import type { PlanTerms } from "@repo/hooks/plan-billing-settings";

const state = vi.hoisted(() => ({
  chapter: {
    data: { subscription_status: "active", past_due_since: null } as
      | {
          subscription_status?: string;
          past_due_since?: string | null;
          chat_only?: boolean;
          chat_only_since?: string | null;
          name?: string;
          kind?: string;
        }
      | undefined,
    isPending: false,
    isError: false,
    fetchStatus: "idle",
    isFetching: false,
    refetch: vi.fn(),
  },
  billing: {
    data: { stripe_customer_id: "cus_1" } as
      | ({
          stripe_customer_id?: string | null;
          subscription_status?: string;
          contact?: { name: string; role: string } | null;
        } & PlanTerms)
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
  checkout: vi.fn(),
  portal: vi.fn(),
  interval: vi.fn(),
  change: vi.fn(),
  free: {
    data: { link: null, brought: [], credits: [] } as FreeMonths | undefined,
    isError: false,
    refetch: vi.fn(),
  },
  offline: false,
  // The address's query, as `useSearchParams` reads it.
  search: "",
  invalidate: vi.fn(),
  replace: vi.fn(),
  goWithinPage: vi.fn(() => true),
}));
const toast = vi.hoisted(() => vi.fn());

// The beta list emptied, so a row hidden only while dues is beta-off would
// show here: these pin that the dues rows are gone, not hidden (#7928).
vi.mock("@repo/validation/beta-off-modules", () => ({
  BETA_OFF_MODULES: [],
  isBetaOffModule: () => false,
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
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
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chapters")>()),
  useCurrentChapter: () => state.chapter,
}));
vi.mock("@repo/hooks/use-billing", () => ({
  useBillingStatus: () => state.billing,
  useCreateCheckout: () => ({ mutateAsync: state.checkout, isPending: false }),
  useCreatePortal: () => ({ mutateAsync: state.portal, isPending: false }),
  useChangePlan: () => ({ mutateAsync: state.change, isPending: false }),
  useSetBillingInterval: () => ({
    mutateAsync: state.interval,
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/free-months", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/free-months")>()),
  useFreeMonths: () => state.free,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () =>
    state.permissions
      ? { data: { permissions: state.permissions }, isSuccess: true }
      : { data: undefined, isSuccess: false },
  useCurrentUser: () => ({ data: { id: "u1", email: state.email } }),
}));

import {
  ACTIVATION_POLL_ATTEMPTS,
  ACTIVATION_POLL_INTERVAL_MS,
} from "@repo/hooks/checkout-return";
import { BillingPage } from "./billing-page";

/** A chapter paying by the month. */
const MONTHLY = {
  stripe_customer_id: "cus_1",
  subscription_id: "sub_1",
  billing_start: "founding",
  founding_number: 7,
  active_through: "2099-10-31",
  billing_interval: "month",
  card_on_file: true,
  first_charge_pending: false,
  next_charge_on: "2099-11-01",
  ends_on: null,
} as const;
/** A founding chapter on its first days, with no card. */
const FOUNDING = {
  ...MONTHLY,
  active_through: "2099-08-31",
  card_on_file: false,
  first_charge_pending: true,
  next_charge_on: "2099-09-01",
} as const;

const setStatus = (status: string | undefined) => {
  state.chapter.data = { subscription_status: status, past_due_since: null };
};
/** Its days ran out, so everything outside chat is read only (#8877). */
const setChatOnly = (status: string, since: string | null = "2020-10-31") => {
  state.chapter.data = {
    subscription_status: status,
    chat_only: true,
    chat_only_since: since,
  };
};

/** Settings › Chapter › Plan and billing in the new look (3F10, #7452). */
describe("Plan and billing", () => {
  beforeEach(() => {
    setStatus("active");
    state.free.data = { link: null, brought: [], credits: [] };
    state.chapter.isPending = false;
    state.chapter.isError = false;
    state.billing.data = { ...MONTHLY };
    state.billing.isPending = false;
    state.billing.isSuccess = true;
    state.billing.isError = false;
    state.billing.fetchStatus = "idle";
    state.permissions = ["billing:view", "billing:manage"];
    state.email = "treasurer@example.test";
    state.offline = false;
    state.search = "";
    for (const fn of [
      state.invalidate,
      state.replace,
      state.goWithinPage,
      state.checkout,
      state.portal,
      state.interval,
      state.change,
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
    expect(screen.getByRole("button", { name: "Active" })).toBeInTheDocument();
    expect(screen.getByText("Frapp Pro, monthly")).toBeInTheDocument();
    expect(screen.getByText("$39 on November 1, 2099")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Go yearly" }),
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

  it("never calls a chapter a paying one before its terms are read", () => {
    state.billing.data = undefined;
    state.billing.isPending = true;
    state.billing.isSuccess = false;
    state.billing.fetchStatus = "fetching";
    const slow = render(<BillingPage />);
    expect(screen.getByLabelText("Loading the plan")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go yearly" })).toBeNull();
    slow.unmount();
    state.billing.isPending = false;
    state.billing.isError = true;
    state.billing.fetchStatus = "idle";
    render(<BillingPage />);
    expect(screen.queryByRole("button", { name: "Go yearly" })).toBeNull();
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

  it("never offers checkout to a past-due chapter, and says its last day", () => {
    setStatus("past_due");
    state.billing.data = { ...MONTHLY, works_until: "2099-11-04" };
    render(<BillingPage />);
    expect(screen.getByText("The card didn't go through")).toBeInTheDocument();
    expect(screen.getByText("Frapp ends November 4, 2099")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Fix card" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /checkout/i })).toBeNull();
  });

  it("sends an unpaid chapter to the card, not a second checkout", () => {
    setChatOnly("past_due");
    render(<BillingPage />);
    expect(
      screen.getByText("Chat only since October 31, 2020"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Bring it back" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Yearly/ })).toBeNull();
  });

  it("shares the link that brings a chapter in, and lists what it earned", async () => {
    state.billing.data = MONTHLY;
    state.free.data = {
      link: "https://app.example.test/from/alpha",
      brought: [{ chapter_id: "c2", name: "Beta", up_and_running: false }],
      credits: [],
    };
    const { unmount } = render(<BillingPage />);
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    expect(screen.getByText("You both get 2 free months")).toBeInTheDocument();
    expect(screen.getByText("Beta")).toBeInTheDocument();
    expect(screen.getByText("Getting started")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    });
    expect(writeText).toHaveBeenCalledWith(
      "https://app.example.test/from/alpha",
    );
    unmount();

    // A council has none to earn.
    state.chapter.data = { subscription_status: "active", kind: "council" };
    render(<BillingPage />);
    expect(screen.queryByText("Bring in a chapter")).toBeNull();
  });

  it("comes back from a summer off with free months in one press", async () => {
    state.billing.data = {
      ...MONTHLY,
      summer_off: {
        state: "on",
        from: "2099-06-01",
        back_on: "2099-08-01",
        free_after: true,
      },
    };
    state.change.mockResolvedValue({});
    render(<BillingPage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Come back now" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(state.change).toHaveBeenCalledWith({ change: "end_summer_off" });
  });

  it("names who hears about the plan first", () => {
    state.billing.data = {
      ...MONTHLY,
      contact: { name: "Dana Whitlow", role: "Treasurer" },
    };
    render(<BillingPage />);
    expect(screen.getByText("Billing contact")).toBeInTheDocument();
    expect(screen.getByText("Dana Whitlow · Treasurer")).toBeInTheDocument();
  });

  it("sends today's checkout request to a canceled chapter", async () => {
    setChatOnly("canceled");
    state.checkout.mockResolvedValue({ url: "https://stripe.test/c" });
    const assign = vi.fn();
    vi.stubGlobal("location", {
      ...window.location,
      assign,
      origin: "https://app.test",
    });
    render(<BillingPage />);
    expect(screen.getByText("Today · $39")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Yearly, $390" }));
    expect(screen.getByText("Today · $390")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Bring it back" }),
    );
    expect(state.checkout).toHaveBeenCalledWith({
      customer_email: "treasurer@example.test",
      success_url: "https://app.test/settings?tab=billing&checkout=success",
      cancel_url: "https://app.test/settings?tab=billing&checkout=cancelled",
      interval: "year",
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
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringMatching(/^Couldn't start checkout\./),
      }),
    );
    expect(screen.getAllByText(/^Incomplete$/).length).toBeGreaterThan(0);
  });

  it("holds the Stripe action offline", () => {
    state.offline = true;
    render(<BillingPage />);
    expect(screen.getByRole("button", { name: "Go yearly" })).toHaveAttribute(
      "aria-describedby",
    );
    expect(state.portal).not.toHaveBeenCalled();
  });

  it("tells a viewer without billing:manage to ask an officer, and invents no errand", () => {
    state.permissions = ["billing:view"];
    setStatus("past_due");
    const { unmount } = render(<BillingPage />);
    expect(
      screen.getByText("Ask an officer to fix the card."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Fix card" })).toBeNull();
    unmount();
    setStatus("active");
    render(<BillingPage />);
    expect(screen.queryByText(/Ask an officer/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Go yearly" })).toBeNull();
  });

  it("shows a founding chapter its date, its first charge and both ways to pay", async () => {
    state.billing.data = { ...FOUNDING };
    state.interval.mockResolvedValue({});
    state.portal.mockResolvedValue({ url: "https://stripe.test/card" });
    const assign = vi.fn();
    vi.stubGlobal("location", {
      ...window.location,
      assign,
      origin: "https://app.test",
    });
    render(<BillingPage />);
    expect(screen.getByText("Founding chapter, 7 of 25")).toBeInTheDocument();
    expect(screen.getByText("Free until August 31, 2099")).toBeInTheDocument();
    expect(screen.getByText("September 1, 2099 · $39")).toBeInTheDocument();
    // Nothing has been charged and there is no card, so neither row shows.
    expect(screen.queryByRole("button", { name: "Receipts" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel plan" })).toBeNull();

    await userEvent.click(screen.getByRole("radio", { name: "Yearly, $390" }));
    expect(state.interval).toHaveBeenCalledWith("year");

    await userEvent.click(screen.getByRole("button", { name: "Add card" }));
    expect(state.portal).toHaveBeenCalledWith({
      return_url: "https://app.test/settings?tab=billing&checkout=returned",
      customer_email: "treasurer@example.test",
      flow: "update_card",
    });
    expect(assign).toHaveBeenCalledWith("https://stripe.test/card");
    vi.unstubAllGlobals();
  });

  it("says the first charge once: in the plan's row when there is a card", () => {
    state.billing.data = { ...FOUNDING, card_on_file: true };
    render(<BillingPage />);
    expect(
      screen.getByText("First charge September 1, 2099 · $39"),
    ).toBeInTheDocument();
    expect(screen.queryByText("First charge")).toBeNull();
    expect(screen.getByRole("radio", { name: "Monthly" })).toBeInTheDocument();
  });

  it("asks a chapter whose first days ran out for a card, and says it is charged today", () => {
    setStatus("past_due");
    state.billing.data = {
      ...FOUNDING,
      active_through: "2020-08-31",
      works_until: "2099-09-03",
    };
    render(<BillingPage />);
    expect(screen.getByText(/^Free period ended/)).toBeInTheDocument();
    expect(screen.getByText("Today · $39")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add card" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Frapp ends September 3, 2099"),
    ).toBeInTheDocument();
  });

  it("comes back from receipts without waiting on a payment", async () => {
    setStatus("past_due");
    state.billing.data = {
      ...FOUNDING,
      first_charge_pending: false,
      stripe_customer_id: "cus_1",
      card_on_file: true,
    };
    state.portal.mockResolvedValue({ url: "https://stripe.test/portal" });
    vi.stubGlobal("location", {
      ...window.location,
      assign: vi.fn(),
      origin: "https://app.test",
    });
    render(<BillingPage />);
    await userEvent.click(screen.getByRole("button", { name: "Receipts" }));
    expect(state.portal).toHaveBeenCalledWith(
      expect.objectContaining({
        return_url: "https://app.test/settings?tab=billing&checkout=changed",
      }),
    );
    vi.unstubAllGlobals();
  });

  it.each(["active", "past_due"])(
    "can still be canceled by a chapter that has paid and lost its card (%s)",
    (status) => {
      setStatus(status);
      state.billing.data = { ...MONTHLY, card_on_file: false };
      render(<BillingPage />);
      expect(
        screen.getByRole("button", { name: "Cancel plan" }),
      ).toBeInTheDocument();
    },
  );

  it("says why the way to pay wasn't saved", async () => {
    state.billing.data = { ...FOUNDING };
    state.interval.mockRejectedValue(new Error("nope"));
    render(<BillingPage />);
    await userEvent.click(screen.getByRole("radio", { name: "Yearly, $390" }));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringMatching(/^Couldn't change how the chapter pays\./),
      }),
    );
  });

  describe("canceling", () => {
    const open = async (terms: PlanTerms) => {
      state.chapter.data = {
        subscription_status: "active",
        name: "Northfield",
      };
      state.billing.data = { ...MONTHLY, ...terms };
      state.change.mockResolvedValue({});
      render(<BillingPage />);
      await userEvent.click(
        screen.getByRole("button", { name: "Cancel plan" }),
      );
      const dialog = screen.getByRole("dialog", {
        name: "Cancel Northfield's plan?",
      });
      return {
        dialog,
        press: (name: string) =>
          userEvent.click(within(dialog).getByRole("button", { name })),
      };
    };
    const offered: PlanTerms = {
      offer: "half_off",
      cancel_ends_on: "2099-10-31",
    };

    it("cancels in one press, with no reason needed", async () => {
      const { dialog, press } = await open(offered);
      expect(dialog).toHaveTextContent("Paid through October 31, 2099.");
      expect(dialog).toHaveTextContent(
        "$19.50 on November 1, 2099, then $39 a month",
      );
      await press("Cancel plan");
      expect(state.change).toHaveBeenCalledWith({ change: "cancel" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(state.portal).not.toHaveBeenCalled();
    });

    it("takes the offer in one press, with the reason picked", async () => {
      const { press } = await open(offered);
      await press("Too expensive");
      await press("Take half off");
      expect(state.change).toHaveBeenCalledWith({
        change: "take_offer",
        offer: "half_off",
        while_canceling: true,
        reason: "too_expensive",
      });
    });

    it("asks what is missing, and sends it only with that reason", async () => {
      const { dialog, press } = await open(offered);
      await press("Missing something");
      await userEvent.type(
        within(dialog).getByRole("textbox", { name: "What's missing?" }),
        "A budget",
      );
      await press("Cancel plan");
      expect(state.change).toHaveBeenLastCalledWith({
        change: "cancel",
        reason: "missing_something",
        comment: "A budget",
      });
    });

    it("asks before losing what was typed, and sends it with the offer too", async () => {
      const { dialog, press } = await open(offered);
      await press("Missing something");
      await userEvent.type(
        within(dialog).getByRole("textbox", { name: "What's missing?" }),
        "A budget",
      );
      await userEvent.keyboard("{Escape}");
      expect(screen.getByText("Discard your changes?")).toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("button", { name: "Keep editing" }),
      );
      await press("Take half off");
      expect(state.change).toHaveBeenLastCalledWith(
        expect.objectContaining({ change: "take_offer", comment: "A budget" }),
      );
    });

    it("has no offer to show a chapter without one, and a way out", async () => {
      const { dialog, press } = await open({
        offer: null,
        cancel_ends_on: null,
      });
      expect(dialog).toHaveTextContent("Ends today.");
      expect(dialog).not.toHaveTextContent("$");
      await press("Keep plan");
      expect(state.change).not.toHaveBeenCalled();
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("stays open and says so when it failed", async () => {
      const { press } = await open(offered);
      state.change.mockRejectedValue(new Error("down"));
      await press("Cancel plan");
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: expect.stringContaining("Couldn't cancel the plan"),
        }),
      );
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("keeps a canceled plan without Stripe's page", async () => {
      state.billing.data = {
        ...MONTHLY,
        next_charge_on: null,
        ends_on: "2099-10-31",
      };
      state.change.mockResolvedValue({});
      render(<BillingPage />);
      await userEvent.click(screen.getByRole("button", { name: "Keep plan" }));
      expect(state.change).toHaveBeenCalledWith({ change: "keep" });
    });
  });

  describe("the summer off", () => {
    const summer = (status: "open" | "taken" | "on"): PlanTerms => ({
      ...MONTHLY,
      next_charge_on: "2099-08-01",
      summer_off: { state: status, from: "2099-06-01", back_on: "2099-08-01" },
    });

    it("is taken from its own row, and undone there", async () => {
      state.change.mockResolvedValue({});
      state.billing.data = summer("open");
      const { rerender } = render(<BillingPage />);
      await userEvent.click(
        screen.getByRole("button", { name: "Take summer off" }),
      );
      expect(state.change).toHaveBeenLastCalledWith({
        change: "take_offer",
        offer: "summer_off",
      });
      state.billing.data = summer("taken");
      rerender(<BillingPage />);
      await userEvent.click(screen.getByRole("button", { name: "Undo" }));
      expect(state.change).toHaveBeenLastCalledWith({
        change: "end_summer_off",
      });
    });

    it("tells an officer who can't change the plan only once it is taken", () => {
      state.permissions = ["billing:view"];
      state.billing.data = summer("open");
      const { rerender } = render(<BillingPage />);
      expect(screen.queryByText("Summer off")).toBeNull();
      state.billing.data = summer("taken");
      rerender(<BillingPage />);
      expect(
        screen.getByText("Summer off from June 1, 2099"),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    });

    it("says what coming back early costs before it charges", async () => {
      setChatOnly("active", "2099-05-31");
      state.change.mockResolvedValue({});
      state.billing.data = summer("on");
      render(<BillingPage />);
      expect(
        screen.getByText("Back August 1, 2099 · $39 a month"),
      ).toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("button", { name: "Come back now" }),
      );
      expect(screen.getByRole("dialog")).toHaveTextContent(
        "$39 is charged today.",
      );
      expect(state.change).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole("button", { name: "Pay $39" }));
      expect(state.change).toHaveBeenCalledWith({
        change: "end_summer_off",
        pay_today: true,
      });
    });
  });

  it("opens Stripe on receipts", async () => {
    state.portal.mockResolvedValue({ url: "https://stripe.test/p" });
    vi.stubGlobal("location", { ...window.location, assign: vi.fn() });
    render(<BillingPage />);
    await userEvent.click(screen.getByRole("button", { name: "Receipts" }));
    expect(state.portal.mock.lastCall?.[0]).not.toHaveProperty("flow");
    vi.unstubAllGlobals();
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
    expect(
      screen.getByText(/To close the chapter for good/),
    ).toBeInTheDocument();
  });

  it("shows a council no table of a chapter's modules", () => {
    state.chapter.data = {
      subscription_status: "active",
      past_due_since: null,
      kind: "council",
    };
    state.billing.data = { ...FOUNDING, plan: "council" };
    render(<BillingPage />);
    expect(
      screen.queryByRole("button", { name: "What your plan includes" }),
    ).toBeNull();
    // Nor an empty box where its rows would be.
    const more = screen.getByRole("heading", { name: "More" });
    expect(
      within(more.closest("section")!).queryByRole("list"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/To close the council for good/),
    ).toBeInTheDocument();
  });

  it("has no member invoices row", () => {
    render(<BillingPage />);
    expect(screen.queryByText("Member invoices")).toBeNull();
    expect(
      screen.getByText(/To close the chapter for good/),
    ).toBeInTheDocument();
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
        screen.getByRole("button", { name: "Go yearly" }),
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
