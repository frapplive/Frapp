"use client";

import { Ban, CircleAlert, CircleCheck, Send } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  INVOICE_ACTION_WORDS as ACTIONS,
  INVOICE_CREATE_WORDS as CREATE,
  INVOICE_MOVE_STATUS,
  canPayInvoice,
  invoiceExportRows,
  invoiceMoves,
  useCreateInvoiceForm,
  type InvoiceMove,
} from "@repo/hooks/invoice-settings";
import {
  INVOICE_FILTERS,
  INVOICE_FILTER_WORDS,
  INVOICE_LIST_WORDS as WORDS,
  PLAN_BILLING_WORDS,
  filterInvoices,
  formatInvoiceAmount,
  invoiceMeta,
  invoiceStatusSymbol,
  invoiceStatusWord,
  useBillingInvoices,
  type BillingInvoice,
  type InvoiceFilter,
} from "@repo/hooks/plan-billing-settings";
import { STATUS_LABELS, moreLabel } from "@repo/validation";
import { isStripeConfigured } from "@/lib/stripe";
import { exportEntries } from "../chat/export-entries";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { Field, SearchField, TextArea, TextField } from "../ui/field";
import { ContextMenu, Menu, MoreMenu, type MenuEntry } from "../ui/menu";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { toast } from "../ui/toast";
import { RowValue } from "./notifications-page";
import { PayInvoiceDialog, type PayableInvoice } from "./pay-invoice";
import { ConfirmDelete } from "./roles-parts";

const tell = (line: string) => toast({ line });

const MOVE_ICONS: Readonly<Record<InvoiceMove, ReactNode>> = {
  send: <Send />,
  markPaid: <CircleCheck />,
  void: <Ban />,
};

const MOVE_WORDS: Readonly<Record<InvoiceMove, string>> = {
  send: ACTIONS.send,
  markPaid: ACTIONS.markPaid,
  void: ACTIONS.void,
};

/**
 * Plan and billing's member invoices (today's `InvoiceList`,
 * `apps/web/components/billing/invoice-list.tsx`), drawn only while dues is
 * on: the chapter's invoices with their counts, a search and the status
 * filter, the server's overdue list, and Export of the invoices shown.
 *
 * An officer (`billing:manage`) has New invoice, and each row's ⋯ (and its
 * right click) holds its moves: Send on a draft; Mark paid on an open one,
 * then Void after a line, red and asked first. Each is today's request and
 * waits while the subscription or the connection can't take a paid write.
 * Your own open invoice has Pay (Stripe's card form, `pay-invoice.tsx`).
 * The phone's list is `apps/mobile/frapp/settings/billing-screen.tsx`.
 */
export function BillingInvoices() {
  const list = useBillingInvoices();
  const { hold } = usePaidWriteHold();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<InvoiceFilter>("all");
  const [creating, setCreating] = useState(false);
  const [voiding, setVoiding] = useState<BillingInvoice | null>(null);
  const [paying, setPaying] = useState<PayableInvoice | null>(null);
  const stripeReady = isStripeConfigured();
  const shown = filterInvoices(list.invoices, {
    search,
    filter,
    overdueIds: list.overdueIds,
    nameOf: list.nameOf,
  });

  const move = (invoice: BillingInvoice, next: InvoiceMove) => {
    list
      .move(invoice, INVOICE_MOVE_STATUS[next])
      .then(tell)
      .catch((error: Error) => tell(error.message));
  };

  const entriesFor = (invoice: BillingInvoice): MenuEntry[] => {
    const moving = list.transitioningId === invoice.id;
    const entries: MenuEntry[] = [];
    for (const kind of invoiceMoves(invoice, list.canManage)) {
      if (kind === "void") entries.push("separator");
      entries.push({
        label: MOVE_WORDS[kind],
        icon: MOVE_ICONS[kind],
        danger: kind === "void",
        disabled: Boolean(hold) || moving,
        detail: hold ?? undefined,
        onSelect: () =>
          kind === "void" ? setVoiding(invoice) : move(invoice, kind),
      });
    }
    return entries;
  };

  let body;
  if (list.status === "loading") {
    body = (
      <Skeleton label={WORDS.loading}>
        <Group>
          <SkeletonRow lead="thing" />
          <SkeletonRow lead="thing" />
        </Group>
      </Skeleton>
    );
  } else if (list.status === "error") {
    body = (
      <ErrorCard
        title={WORDS.loadFailed}
        error={list.error}
        onRetry={list.retry}
        retrying={list.retrying}
      />
    );
  } else if (shown.length === 0) {
    body =
      filter === "all" && !search.trim() ? (
        <EmptyLine>{list.canManage ? WORDS.empty : WORDS.emptyMember}</EmptyLine>
      ) : (
        <EmptyLine
          action={
            <LinkButton
              onClick={() => {
                setSearch("");
                setFilter("all");
              }}
            >
              {WORDS.clearFilters}
            </LinkButton>
          }
        >
          {WORDS.noMatches}
        </EmptyLine>
      );
  } else {
    body = (
      <Group>
        {shown.map((invoice) => {
          const overdue = list.overdueIds.has(invoice.id);
          const entries = entriesFor(invoice);
          const row = (
            <Row
              lead={
                overdue ? (
                  <StatusSymbol
                    status="late"
                    word={STATUS_LABELS.invoice.OVERDUE}
                  />
                ) : (
                  <StatusSymbol
                    status={invoiceStatusSymbol(invoice.status)}
                    word={invoiceStatusWord(invoice.status)}
                  />
                )
              }
              title={invoice.title}
              meta={[
                invoiceStatusWord(invoice.status),
                overdue ? STATUS_LABELS.invoice.OVERDUE : null,
                invoiceMeta(
                  invoice,
                  list.canManage ? list.nameOf(invoice.user_id) : null,
                ),
              ]
                .filter(Boolean)
                .join(" · ")}
              trailing={
                <>
                  <RowValue>{formatInvoiceAmount(invoice.amount)}</RowValue>
                  {canPayInvoice(invoice, list.viewerId, stripeReady) ? (
                    <Button
                      size="small"
                      variant="main"
                      onClick={() =>
                        setPaying({
                          id: invoice.id,
                          title: invoice.title,
                          amount: invoice.amount,
                        })
                      }
                    >
                      {ACTIONS.pay}
                    </Button>
                  ) : null}
                  <MoreMenu
                    size="small"
                    label={moreLabel(invoice.title)}
                    entries={entries}
                  />
                </>
              }
            />
          );
          return entries.length > 0 ? (
            <ContextMenu
              key={invoice.id}
              entries={entries}
              label={moreLabel(invoice.title)}
            >
              <div>{row}</div>
            </ContextMenu>
          ) : (
            <div key={invoice.id}>{row}</div>
          );
        })}
      </Group>
    );
  }

  return (
    <section
      aria-labelledby="invoice-list-heading"
      className="fr:flex fr:flex-col fr:gap-3"
    >
      <div id="invoice-list-heading">
        <SectionHeader
          title={PLAN_BILLING_WORDS.invoices}
          count={
            list.status === "ready"
              ? WORDS.counts(list.openCount, list.overdueCount, list.paidCount)
              : undefined
          }
          action={
            <div className="fr:flex fr:items-center fr:gap-3">
              {shown.length > 0 ? (
                <Menu
                  label={ACTIONS.exportLabel}
                  entries={() =>
                    exportEntries(ACTIONS.exportFilePrefix, () =>
                      invoiceExportRows(shown),
                    )
                  }
                  trigger={<LinkButton>{ACTIONS.export}</LinkButton>}
                />
              ) : null}
              {list.canManage ? (
                <Button
                  size="small"
                  variant="main"
                  unmet={hold}
                  onClick={() => setCreating(true)}
                >
                  {ACTIONS.create}
                </Button>
              ) : null}
            </div>
          }
        />
      </div>
      <SearchField
        size="base"
        value={search}
        onChange={setSearch}
        placeholder={WORDS.search}
        label={WORDS.searchLabel}
      />
      <div className="fr:flex fr:flex-wrap fr:gap-1.5">
        {INVOICE_FILTERS.filter(
          // The overdue filter needs the server's list.
          (option) => option !== "overdue" || list.overdueCount !== null,
        ).map((option) => (
          <Chip
            key={option}
            pressed={filter === option}
            onPress={() => setFilter(option)}
          >
            {INVOICE_FILTER_WORDS[option]}
          </Chip>
        ))}
      </div>
      {list.canManage && (list.overdueFailed || list.overdueTotal > 0) ? (
        <p className="fr:m-0 fr:flex fr:items-center fr:gap-2 fr:text-label fr:text-bad">
          <CircleAlert
            aria-hidden="true"
            className="fr:size-icon-small fr:shrink-0"
          />
          {list.overdueFailed
            ? WORDS.overdueFailed
            : WORDS.overdueCount(list.overdueTotal)}
        </p>
      ) : null}
      {body}
      <Dialog
        open={creating}
        onOpenChange={setCreating}
        size="wide"
        title={CREATE.title}
        line={CREATE.line}
      >
        {creating ? (
          <CreateInvoiceForm onClose={() => setCreating(false)} />
        ) : null}
      </Dialog>
      <ConfirmDelete
        open={voiding !== null}
        onOpenChange={(open) => (open ? undefined : setVoiding(null))}
        words={{
          title: voiding ? ACTIONS.voidTitle(voiding.title) : "",
          body: ACTIONS.voidBody,
          action: ACTIONS.void,
        }}
        unmet={hold}
        onConfirm={() => {
          if (voiding) move(voiding, "void");
          setVoiding(null);
        }}
      />
      <PayInvoiceDialog invoice={paying} onClose={() => setPaying(null)} />
    </section>
  );
}

/** Create draft: today's dialog's fields, Create greyed until each is set. */
function CreateInvoiceForm({ onClose }: { onClose: () => void }) {
  const form = useCreateInvoiceForm({ tell });
  const { hold } = usePaidWriteHold();
  const unmet = hold ?? form.unmet;
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (unmet || form.saving) return;
        void form.save().then((done) => {
          if (done) onClose();
        });
      }}
    >
      <Field label={CREATE.member}>
        <Picker<string>
          value={form.draft.member || null}
          placeholder={CREATE.pickMember}
          options={form.members}
          onChange={(member) => form.set({ member })}
        />
      </Field>
      <Field label={CREATE.name}>
        <TextField
          size="base"
          value={form.draft.title}
          placeholder={CREATE.namePlaceholder}
          onChange={(event) => form.set({ title: event.target.value })}
        />
      </Field>
      <Field label={CREATE.description}>
        <TextArea
          value={form.draft.description}
          onChange={(event) => form.set({ description: event.target.value })}
        />
      </Field>
      <div className="fr:grid fr:grid-cols-2 fr:gap-3">
        <Field label={CREATE.amount}>
          <TextField
            size="base"
            inputMode="decimal"
            value={form.draft.amount}
            onChange={(event) => form.set({ amount: event.target.value })}
          />
        </Field>
        <Field label={CREATE.due}>
          <DateField
            value={form.draft.due}
            placeholder={CREATE.pickDue}
            onChange={(due) => form.set({ due })}
          />
        </Field>
      </div>
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
        <Button variant="quiet" onClick={onClose}>
          {CREATE.cancel}
        </Button>
        <Button
          type="submit"
          variant="main"
          unmet={unmet ?? null}
          pending={form.saving}
        >
          {CREATE.submit}
        </Button>
      </div>
    </form>
  );
}
