import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  stripeReady: true,
  mine: {
    userId: "me",
    status: "ready" as "ready" | "loading" | "error",
    error: null as Error | null,
    retry: vi.fn(),
    retrying: false,
    invoices: [] as {
      id: string;
      user_id: string;
      title: string;
      amount: number;
      status: "OPEN" | "PAID" | "VOID" | "DRAFT";
      due_date: string;
    }[],
    owed: 0,
  },
}));

vi.mock("@/lib/stripe", () => ({
  isStripeConfigured: () => state.stripeReady,
  getStripe: () => null,
}));
vi.mock("@repo/hooks/invoice-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/invoice-settings")>()),
  useMyInvoices: () => state.mine,
}));
vi.mock("./pay-invoice", () => ({
  PayInvoiceDialog: ({ invoice }: { invoice: { title: string } | null }) =>
    invoice ? <p>Paying {invoice.title}</p> : null,
}));

import { MyInvoices } from "./my-invoices";

const OPEN = {
  id: "i1",
  user_id: "me",
  title: "Fall dues",
  amount: 15000,
  status: "OPEN" as const,
  due_date: "2026-12-01",
};

/** Settings › Account › My invoices (#7900). */
describe("My invoices", () => {
  beforeEach(() => {
    state.stripeReady = true;
    state.mine.status = "ready";
    state.mine.invoices = [];
    state.mine.owed = 0;
  });

  it("lists your invoices with what you owe, and Pay on an open one", async () => {
    state.mine.invoices = [OPEN, { ...OPEN, id: "i2", title: "Spring dues", status: "PAID" }];
    state.mine.owed = 15000;
    render(<MyInvoices />);
    expect(screen.getByText("You owe $150.00")).toBeInTheDocument();
    const pay = screen.getAllByRole("button", { name: "Pay" });
    expect(pay).toHaveLength(1);
    await userEvent.click(pay[0]!);
    expect(screen.getByText("Paying Fall dues")).toBeInTheDocument();
  });

  it("offers no Pay where Stripe isn't set up", () => {
    state.stripeReady = false;
    state.mine.invoices = [OPEN];
    render(<MyInvoices />);
    expect(screen.queryByRole("button", { name: "Pay" })).toBeNull();
  });

  it("says when there is nothing, and when the read failed", () => {
    const { unmount } = render(<MyInvoices />);
    expect(screen.getByText("Nothing billed to you yet.")).toBeInTheDocument();
    unmount();
    state.mine.status = "error";
    render(<MyInvoices />);
    expect(screen.getByText("Couldn't load your invoices")).toBeInTheDocument();
  });
});
