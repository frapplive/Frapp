"use client";

import { useState } from "react";
import { formatDay } from "@repo/formatting";
import { memberLabel } from "./display-names";
import { errorCopy } from "./error-copy";
import {
  formatInvoiceAmount,
  type BillingInvoice,
} from "./plan-billing-settings";
import { useCreateInvoice, useInvoices } from "./use-invoices";
import { useMembers } from "./use-members";
import { useCurrentUser } from "./use-user";

/**
 * The member invoices' moves in the new Frapp (#7900): what today's
 * `InvoiceList` and `MyInvoicesSection` do (`apps/web/components/billing/`,
 * `apps/web/components/personal-settings/`), moved into the new Settings.
 * Web's list (`apps/web/frapp/settings/billing-invoices.tsx`) and My
 * invoices (`apps/web/frapp/settings/my-invoices.tsx`) and the phone's
 * (`apps/mobile/frapp/settings/billing-screen.tsx`,
 * `apps/mobile/frapp/settings/my-invoices-screen.tsx`) share the words and
 * rules here. The calls are today's: `POST /v1/invoices` (Create draft),
 * `POST /v1/invoices/:id/status` (Send, Mark paid, Void), both
 * `billing:manage`; `POST /v1/invoices/:id/payment-intent` (Pay), the
 * caller's own OPEN invoice only (`financial-invoice.controller.ts`).
 */

export const INVOICE_ACTION_WORDS = {
  create: "New invoice",
  export: "Export",
  exportLabel: "Export invoices",
  pay: "Pay",
  send: "Send",
  markPaid: "Mark paid",
  void: "Void",
  voidTitle: (title: string) => `Void ${title}?`,
  voidBody: "The member is no longer asked to pay it, and it can't be reopened.",
  /** Today's export file name (`invoices-<day>.csv`). */
  exportFilePrefix: "invoices",
} as const;

export const INVOICE_CREATE_WORDS = {
  title: "New invoice",
  line: "Drafts stay hidden from the member until you send them.",
  member: "Member",
  pickMember: "Pick one",
  name: "Title",
  namePlaceholder: "Fall 2026 dues",
  description: "Description",
  amount: "Amount (USD)",
  due: "Due date",
  pickDue: "Pick a day",
  cancel: "Cancel",
  submit: "Create draft",
  needMember: "Pick a member",
  needName: "Add a title",
  needAmount: "Enter an amount above zero",
  needDue: "Pick a due date",
  drafted: "Invoice drafted. Send it to notify the member.",
  failed: "Couldn't create invoice",
} as const;

export const PAY_INVOICE_WORDS = {
  title: (title: string) => `Pay ${title}`,
  line: (amount: string) => `${amount} due to your chapter.`,
  preparing: "Preparing payment…",
  pay: (amount: string) => `Pay ${amount}`,
  processing: "Processing…",
  failedFallback: "Payment failed. Please try again.",
  needsAuth:
    "This payment needs additional authentication that could not be completed. Please try again.",
  paid: "Payment complete. This invoice is now marked paid.",
  received:
    "Payment received. Your chapter's records update as soon as the confirmation lands, usually within a minute.",
  tryAgain: "Try again",
  done: "Done",
} as const;

/**
 * How often an open Pay sheet re-reads a payment the poll left
 * unconfirmed, so a processing payment that fails later still ends in
 * front of the member (#3460, today's `PENDING_REREAD_MS`).
 */
export const PAY_PENDING_REREAD_MS = 10_000;

export const MY_INVOICES_WORDS = {
  title: "My invoices",
  owe: (amount: string) => `You owe ${amount}`,
  none: "Nothing billed to you yet.",
  loading: "Loading your invoices",
  loadFailed: "Couldn't load your invoices",
} as const;

/** An officer's moves on one invoice, in the menu's order (today's buttons). */
export type InvoiceMove = "send" | "markPaid" | "void";

/**
 * What an officer can do to an invoice: a draft is sent; an open one is
 * marked paid or, rarely, voided (last, after a line, asked first). Paid
 * and void are done, so they offer nothing. A viewer without
 * `billing:manage` is offered nothing.
 */
export function invoiceMoves(
  invoice: Pick<BillingInvoice, "status">,
  canManage: boolean,
): InvoiceMove[] {
  if (!canManage) return [];
  if (invoice.status === "DRAFT") return ["send"];
  if (invoice.status === "OPEN") return ["markPaid", "void"];
  return [];
}

/** The status a move sends (`POST /v1/invoices/:id/status`). */
export const INVOICE_MOVE_STATUS: Readonly<
  Record<InvoiceMove, "OPEN" | "PAID" | "VOID">
> = { send: "OPEN", markPaid: "PAID", void: "VOID" };

/**
 * Whether Pay is offered: the viewer's own OPEN invoice, with Stripe set up
 * here. A treasurer's list holds other members' invoices, so ownership
 * gates it and not the status alone; the server's 403 is the enforcement.
 */
export function canPayInvoice(
  invoice: Pick<BillingInvoice, "status" | "user_id">,
  viewerId: string | null | undefined,
  stripeReady: boolean,
): boolean {
  return (
    stripeReady &&
    invoice.status === "OPEN" &&
    !!viewerId &&
    invoice.user_id === viewerId
  );
}

/** Today's export columns (`InvoiceList`'s Export selected). */
export function invoiceExportRows(
  invoices: readonly BillingInvoice[],
): Record<string, string>[] {
  return invoices.map((invoice) => ({
    Title: invoice.title,
    Amount: formatInvoiceAmount(invoice.amount),
    Status: invoice.status,
    // ISO, so a spreadsheet sorts it.
    "Due Date": invoice.due_date ?? "",
    "Member ID": invoice.user_id,
  }));
}

/** Dollars typed ("25", "25.50", "$1,200") to cents, or `null`. */
export function invoiceAmountCents(typed: string): number | null {
  const cleaned = typed.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const cents = Math.round(Number(cleaned) * 100);
  return cents > 0 ? cents : null;
}

export type InvoiceDraft = {
  member: string;
  title: string;
  description: string;
  amount: string;
  due: string | null;
};

const EMPTY_DRAFT: InvoiceDraft = {
  member: "",
  title: "",
  description: "",
  amount: "",
  due: null,
};

/**
 * Create draft: today's dialog's fields and checks, the first missing one
 * holding the button (`unmet`). Saved as a draft, which the member doesn't
 * see until an officer sends it.
 */
export function useCreateInvoiceForm({
  tell,
}: {
  tell: (line: string) => void;
}) {
  const [draft, setDraft] = useState<InvoiceDraft>(EMPTY_DRAFT);
  const members = useMembers();
  const create = useCreateInvoice();
  const options = (
    Array.isArray(members.data)
      ? (members.data as { user_id?: string | null; display_name?: unknown }[])
      : []
  )
    .filter((member) => member.user_id)
    .map((member) => ({
      value: String(member.user_id),
      label: memberLabel(member.display_name, member.user_id ?? ""),
    }));
  const cents = invoiceAmountCents(draft.amount);
  const unmet = !draft.member
    ? INVOICE_CREATE_WORDS.needMember
    : !draft.title.trim()
      ? INVOICE_CREATE_WORDS.needName
      : cents === null
        ? INVOICE_CREATE_WORDS.needAmount
        : !draft.due
          ? INVOICE_CREATE_WORDS.needDue
          : null;
  return {
    draft,
    set: (patch: Partial<InvoiceDraft>) =>
      setDraft((before) => ({ ...before, ...patch })),
    members: options,
    unmet,
    saving: create.isPending,
    async save(): Promise<boolean> {
      if (unmet || cents === null || !draft.due) return false;
      try {
        await create.mutateAsync({
          user_id: draft.member,
          title: draft.title.trim(),
          description: draft.description.trim() || undefined,
          amount: cents,
          due_date: draft.due,
        });
        tell(INVOICE_CREATE_WORDS.drafted);
        setDraft(EMPTY_DRAFT);
        return true;
      } catch (error) {
        tell(`${INVOICE_CREATE_WORDS.failed}. ${errorCopy(error)}`);
        return false;
      }
    },
  };
}

/**
 * My invoices: the viewer's own, read filtered to their id so a
 * treasurer's device doesn't cache the chapter's ledger to draw one
 * person's (`useInvoices`). Drafts are the treasurer's work and never
 * shown. Unpaid first, then newest due first; `owed` sums the open ones.
 */
export function useMyInvoices() {
  const me = useCurrentUser();
  const userId = (me.data as { id?: string } | undefined)?.id ?? null;
  const read = useInvoices(userId ?? undefined, { enabled: Boolean(userId) });
  const invoices = (
    Array.isArray(read.data) ? (read.data as BillingInvoice[]) : []
  )
    .filter((invoice) => invoice.user_id === userId)
    .filter((invoice) => invoice.status !== "DRAFT")
    .sort((a, b) => {
      const openA = a.status === "OPEN" ? 0 : 1;
      const openB = b.status === "OPEN" ? 0 : 1;
      if (openA !== openB) return openA - openB;
      return a.due_date < b.due_date ? 1 : -1;
    });
  const owed = invoices
    .filter((invoice) => invoice.status === "OPEN")
    .reduce((sum, invoice) => sum + invoice.amount, 0);
  const failed = me.isError || read.isError;
  return {
    userId,
    status: failed
      ? ("error" as const)
      : !userId || read.isPending
        ? ("loading" as const)
        : ("ready" as const),
    error: read.error ?? me.error,
    retry: () => {
      void me.refetch();
      void read.refetch();
    },
    retrying: me.isFetching || read.isFetching,
    invoices,
    owed,
  };
}

/** A My invoices row's meta line: the due day and the description. */
export function myInvoiceMeta(invoice: BillingInvoice): string {
  const due = formatDay(invoice.due_date);
  return [due ? `Due ${due}` : null, invoice.description || null]
    .filter(Boolean)
    .join(" · ");
}
