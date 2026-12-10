"use client";

import { ChevronRight, CircleAlert } from "lucide-react";
import { useState } from "react";
import {
  BILLING_INVOICES_PATH,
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
import { STATUS_LABELS } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { currentAppAddress } from "../preview.js";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { SearchField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { toast } from "../ui/toast";
import { RowValue } from "./notifications-page";

/**
 * Today's member invoices page, marked to stay on today's app: the old-link
 * map (3F10) would otherwise send `/settings?tab=billing&page=invoices` back
 * here to the new list.
 */
const TODAYS_INVOICES_PAGE = (() => {
  const [pathname = "/settings", search = ""] =
    BILLING_INVOICES_PATH.split("?");
  return currentAppAddress(pathname, search);
})();

/**
 * Plan and billing's member invoices (today's `InvoiceList`), drawn only
 * while dues is on: the chapter's invoices with their counts, a search and
 * the status filter, the server's overdue list, and an officer's Send, Mark
 * paid and Void, each the request today's list sends and each held while the
 * subscription or the connection can't take a paid write.
 *
 * Create, Pay and Export stay on today's page for now, behind one row:
 * Pay needs Stripe's card form, which only today's tree loads.
 */
export function BillingInvoices() {
  const list = useBillingInvoices();
  const { hold } = usePaidWriteHold();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<InvoiceFilter>("all");
  const shown = filterInvoices(list.invoices, {
    search,
    filter,
    overdueIds: list.overdueIds,
    nameOf: list.nameOf,
  });

  const move = (invoice: BillingInvoice, next: "OPEN" | "PAID" | "VOID") => {
    list
      .move(invoice, next)
      .then((line) => toast({ line }))
      .catch((error: Error) => toast({ line: error.message }));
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
        <EmptyLine>
          {list.canManage ? WORDS.empty : WORDS.emptyMember}
        </EmptyLine>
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
          const moving = list.transitioningId === invoice.id;
          return (
            <Row
              key={invoice.id}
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
                  {list.canManage && invoice.status === "DRAFT" ? (
                    <Button
                      size="small"
                      unmet={hold}
                      pending={moving}
                      onClick={() => move(invoice, "OPEN")}
                    >
                      {WORDS.send}
                    </Button>
                  ) : null}
                  {list.canManage && invoice.status === "OPEN" ? (
                    <>
                      <Button
                        size="small"
                        unmet={hold}
                        pending={moving}
                        onClick={() => move(invoice, "PAID")}
                      >
                        {WORDS.markPaid}
                      </Button>
                      <Button
                        size="small"
                        variant="quietDanger"
                        unmet={hold}
                        pending={moving}
                        onClick={() => move(invoice, "VOID")}
                      >
                        {WORDS.void}
                      </Button>
                    </>
                  ) : null}
                </>
              }
            />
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
      <Group>
        <Row
          size="compact"
          title={WORDS.more}
          href={TODAYS_INVOICES_PAGE}
          trailing={
            <>
              <RowValue>{WORDS.moreMeta}</RowValue>
              <ChevronRight
                aria-hidden="true"
                className="fr:size-icon-small fr:text-text-faint"
              />
            </>
          }
        />
      </Group>
    </section>
  );
}
