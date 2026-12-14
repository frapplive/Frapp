"use client";

import { useState } from "react";
import {
  INVOICE_ACTION_WORDS as ACTIONS,
  MY_INVOICES_WORDS as WORDS,
  canPayInvoice,
  useMyInvoices,
} from "@repo/hooks/invoice-settings";
import {
  formatInvoiceAmount,
  invoiceMeta,
  invoiceStatusSymbol,
  invoiceStatusWord,
} from "@repo/hooks/plan-billing-settings";
import { isStripeConfigured } from "@/lib/stripe";
import { Button } from "../ui/button";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { RowValue } from "./notifications-page";
import { PayInvoiceDialog, type PayableInvoice } from "./pay-invoice";

/**
 * Settings › Account › My invoices (#7900): the dues this member owes the
 * active chapter, and Pay on each open one, as today's `MyInvoicesSection`
 * (`apps/web/components/personal-settings/my-invoices-section.tsx`) under
 * `/preferences?section=invoices`. Only the viewer's own rows, unpaid first;
 * drafts never show. What is owed is the header's count, not a sentence.
 * Hidden while dues is beta-off (`my-invoices` in `settings-search.ts`).
 * The phone's screen is `apps/mobile/frapp/settings/my-invoices-screen.tsx`,
 * which has no Pay.
 */
export function MyInvoices() {
  const mine = useMyInvoices();
  const [paying, setPaying] = useState<PayableInvoice | null>(null);
  const stripeReady = isStripeConfigured();

  let body;
  if (mine.status === "loading") {
    body = (
      <Skeleton label={WORDS.loading}>
        <Group>
          <SkeletonRow lead="thing" />
          <SkeletonRow lead="thing" />
        </Group>
      </Skeleton>
    );
  } else if (mine.status === "error") {
    body = (
      <ErrorCard
        title={WORDS.loadFailed}
        error={mine.error}
        onRetry={mine.retry}
        retrying={mine.retrying}
      />
    );
  } else if (mine.invoices.length === 0) {
    body = <EmptyLine>{WORDS.none}</EmptyLine>;
  } else {
    body = (
      <Group>
        {mine.invoices.map((invoice) => (
          <Row
            key={invoice.id}
            lead={
              <StatusSymbol
                status={invoiceStatusSymbol(invoice.status)}
                word={invoiceStatusWord(invoice.status)}
              />
            }
            title={invoice.title}
            meta={invoiceMeta(invoice, null) || undefined}
            trailing={
              <>
                <RowValue>{formatInvoiceAmount(invoice.amount)}</RowValue>
                {canPayInvoice(invoice, mine.userId, stripeReady) ? (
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
              </>
            }
          />
        ))}
      </Group>
    );
  }

  return (
    <section
      id="my-invoices"
      aria-label={WORDS.title}
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader
        title={WORDS.title}
        count={
          mine.status === "ready" && mine.owed > 0
            ? WORDS.owe(formatInvoiceAmount(mine.owed))
            : undefined
        }
      />
      {body}
      <PayInvoiceDialog invoice={paying} onClose={() => setPaying(null)} />
    </section>
  );
}
