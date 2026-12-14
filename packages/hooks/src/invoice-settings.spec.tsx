import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  canPayInvoice,
  invoiceAmountCents,
  invoiceExportRows,
  invoiceMoves,
  useCreateInvoiceForm,
  useMyInvoices,
} from "./invoice-settings";
import type { BillingInvoice } from "./plan-billing-settings";
import { createHookWrapper } from "./test-utils";

const invoice = (patch: Partial<BillingInvoice>): BillingInvoice => ({
  id: "i1",
  user_id: "u1",
  title: "Fall dues",
  amount: 15000,
  status: "OPEN",
  due_date: "2026-12-01",
  ...patch,
});

describe("an invoice's moves (#7900)", () => {
  it("sends a draft, marks an open one paid or voids it, and offers a reader nothing", () => {
    expect(invoiceMoves({ status: "DRAFT" }, true)).toEqual(["send"]);
    expect(invoiceMoves({ status: "OPEN" }, true)).toEqual([
      "markPaid",
      "void",
    ]);
    expect(invoiceMoves({ status: "PAID" }, true)).toEqual([]);
    expect(invoiceMoves({ status: "VOID" }, true)).toEqual([]);
    expect(invoiceMoves({ status: "OPEN" }, false)).toEqual([]);
  });

  it("offers Pay on the viewer's own open invoice, only where Stripe is set up", () => {
    const mine = invoice({ user_id: "me" });
    expect(canPayInvoice(mine, "me", true)).toBe(true);
    expect(canPayInvoice(mine, "me", false)).toBe(false);
    expect(canPayInvoice(mine, "someone-else", true)).toBe(false);
    expect(canPayInvoice(mine, null, true)).toBe(false);
    expect(canPayInvoice({ ...mine, status: "PAID" }, "me", true)).toBe(false);
  });

  it("reads typed dollars as cents, and refuses what isn't an amount", () => {
    expect(invoiceAmountCents("150")).toBe(15000);
    expect(invoiceAmountCents("$1,200.5")).toBe(120050);
    expect(invoiceAmountCents("0")).toBeNull();
    expect(invoiceAmountCents("1.234")).toBeNull();
    expect(invoiceAmountCents("ten")).toBeNull();
  });

  it("exports today's columns", () => {
    expect(invoiceExportRows([invoice({})])).toEqual([
      {
        Title: "Fall dues",
        Amount: "$150.00",
        Status: "OPEN",
        "Due Date": "2026-12-01",
        "Member ID": "u1",
      },
    ]);
  });
});

describe("useCreateInvoiceForm", () => {
  it("holds Create until each field is set, then drafts with today's request", async () => {
    const client = {
      GET: vi.fn().mockResolvedValue({
        data: [{ user_id: "u2", display_name: "Sam Rivera" }],
      }),
      POST: vi.fn().mockResolvedValue({ data: { id: "new" } }),
    };
    const tell = vi.fn();
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });
    const { result } = renderHook(() => useCreateInvoiceForm({ tell }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.members).toHaveLength(1));
    expect(result.current.members[0]).toEqual({
      value: "u2",
      label: "Sam Rivera",
    });
    expect(result.current.unmet).toBe("Pick a member");
    act(() => result.current.set({ member: "u2", title: " Fall dues " }));
    expect(result.current.unmet).toBe("Enter an amount above zero");
    act(() => result.current.set({ amount: "150.50" }));
    expect(result.current.unmet).toBe("Pick a due date");
    act(() => result.current.set({ due: "2026-12-01" }));
    expect(result.current.unmet).toBeNull();
    let saved = false;
    await act(async () => {
      saved = await result.current.save();
    });
    expect(saved).toBe(true);
    expect(client.POST).toHaveBeenCalledWith("/v1/invoices", {
      body: {
        user_id: "u2",
        title: "Fall dues",
        description: undefined,
        amount: 15050,
        due_date: "2026-12-01",
      },
    });
    expect(tell).toHaveBeenCalledWith(
      "Invoice drafted. Send it to notify the member.",
    );
    expect(result.current.draft.title).toBe("");
  });
});

describe("useMyInvoices", () => {
  it("reads only the viewer's, hides drafts, puts unpaid first and sums what is owed", async () => {
    const client = {
      GET: vi.fn(async (path: string) =>
        path === "/v1/users/me"
          ? { data: { id: "me" } }
          : {
              data: [
                invoice({ id: "paid", user_id: "me", status: "PAID" }),
                invoice({ id: "draft", user_id: "me", status: "DRAFT" }),
                invoice({ id: "other", user_id: "them" }),
                invoice({ id: "open", user_id: "me", amount: 2500 }),
              ],
            },
      ),
    };
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });
    const { result } = renderHook(() => useMyInvoices(), { wrapper });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.invoices.map((row) => row.id)).toEqual([
      "open",
      "paid",
    ]);
    expect(result.current.owed).toBe(2500);
    expect(client.GET).toHaveBeenCalledWith("/v1/invoices", {
      signal: expect.any(AbortSignal),
      params: { query: { user_id: "me" } },
    });
  });
});
