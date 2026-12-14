"use client";

import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { useCallback, useEffect, useState } from "react";
import {
  payIntentErrorCopy,
  paymentFailedCopy,
  useAwaitInvoicePaid,
  usePayInvoice,
  type AwaitInvoicePaidResult,
} from "@repo/hooks";
import {
  PAY_INVOICE_WORDS as WORDS,
  PAY_PENDING_REREAD_MS,
} from "@repo/hooks/invoice-settings";
import { formatInvoiceAmount } from "@repo/hooks/plan-billing-settings";
import { getStripe } from "@/lib/stripe";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

export type PayableInvoice = { id: string; title: string; amount: number };

/**
 * How the attempt ended, as the server reports it: paid, failed (the
 * `payment_intent.payment_failed` webhook recorded it on the invoice,
 * #3460), or still unconfirmed when the poll gave up.
 */
type Outcome = (AwaitInvoicePaidResult & { since: number }) | null;

/**
 * Pay one of your own open invoices (#7900), today's `PayInvoiceDialog`
 * (`apps/web/components/billing/pay-invoice-dialog.tsx`) in the new look:
 * the same calls, the same polling and the same words. Each open mints a new
 * PaymentIntent, a confirmed payment waits for the server to say PAID, and
 * a processing one keeps being asked about while the dialog shows it.
 * Draws nothing when Stripe isn't set up here, so it can't be opened by any
 * route. The phone has no Pay (the owner's call: paying outside the App
 * Store).
 */
export function PayInvoiceDialog({
  invoice,
  onClose,
}: {
  invoice: PayableInvoice | null;
  onClose: () => void;
}) {
  const stripePromise = getStripe();
  const payInvoice = usePayInvoice();
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const { mutateAsync: rereadOnce } = useAwaitInvoicePaid({ attempts: 1 });
  const open = invoice !== null;
  const invoiceId = invoice?.id ?? null;
  const { mutate: createIntent, reset: resetIntent } = payInvoice;

  // Each call is a new attempt: the pay route stamps it and clears the last
  // attempt's recorded failure (#3460), so Try again comes back through here.
  const startAttempt = useCallback(
    (id: string) => {
      setClientSecret(null);
      setOutcome(null);
      resetIntent();
      createIntent(id, {
        onSuccess: (data) =>
          setClientSecret(
            (data as { client_secret?: string } | undefined)?.client_secret ??
              null,
          ),
      });
    },
    [createIntent, resetIntent],
  );

  useEffect(() => {
    if (!invoiceId || !stripePromise) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new PaymentIntent per open: a leftover secret would charge the last invoice
    startAttempt(invoiceId);
  }, [invoiceId, stripePromise, startAttempt]);

  // While it says "Payment received", keep asking: paid settles it, and a
  // failure recorded after the submit ends it as one.
  const pendingSince = outcome?.outcome === "pending" ? outcome.since : null;
  useEffect(() => {
    if (!invoiceId || pendingSince === null) return;
    let stopped = false;
    const timer = setInterval(() => {
      void rereadOnce({ invoiceId, since: pendingSince })
        .then((next) => {
          if (stopped || next.outcome === "pending") return;
          setOutcome({ ...next, since: pendingSince });
        })
        .catch(() => {
          // A failed read says nothing about the payment; the next tick asks.
        });
    }, PAY_PENDING_REREAD_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [invoiceId, pendingSince, rereadOnce]);

  if (!invoice || !stripePromise) return null;
  const amount = formatInvoiceAmount(invoice.amount);

  let body;
  if (outcome?.outcome === "failed") {
    body = (
      <Ending
        line={paymentFailedCopy(outcome.reason)}
        bad
        action={WORDS.tryAgain}
        onAction={() => startAttempt(invoice.id)}
      />
    );
  } else if (outcome) {
    body = (
      <Ending
        line={outcome.outcome === "paid" ? WORDS.paid : WORDS.received}
        action={WORDS.done}
        onAction={onClose}
      />
    );
  } else if (payInvoice.isError) {
    body = (
      <p role="alert" className="fr:m-0 fr:text-label fr:text-bad">
        {payIntentErrorCopy(payInvoice.error)}
      </p>
    );
  } else if (clientSecret) {
    body = (
      <Elements stripe={stripePromise} options={{ clientSecret }}>
        <PayForm
          invoiceId={invoice.id}
          amount={amount}
          onOutcome={setOutcome}
        />
      </Elements>
    );
  } else {
    body = (
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        {WORDS.preparing}
      </p>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? undefined : onClose())}
      title={WORDS.title(invoice.title)}
      line={WORDS.line(amount)}
    >
      {body}
    </Dialog>
  );
}

function Ending({
  line,
  bad = false,
  action,
  onAction,
}: {
  line: string;
  bad?: boolean;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <p
        role={bad ? "alert" : "status"}
        className={
          bad
            ? "fr:m-0 fr:text-label fr:text-bad"
            : "fr:m-0 fr:text-label fr:text-text"
        }
      >
        {line}
      </p>
      <div className="fr:flex fr:justify-end">
        <Button variant="main" onClick={onAction}>
          {action}
        </Button>
      </div>
    </div>
  );
}

/** The confirm step, inside `<Elements>`, where Stripe's hooks resolve. */
function PayForm({
  invoiceId,
  amount,
  onOutcome,
}: {
  invoiceId: string;
  amount: string;
  onOutcome: (outcome: NonNullable<Outcome>) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const awaitPaid = useAwaitInvoicePaid();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!stripe || !elements) return;
    setSubmitting(true);
    setError(null);
    // This try's own moment: an earlier try's decline still recorded on the
    // invoice must not read as this one's.
    const since = Date.now();
    // 3-D Secure stays in Stripe's own modal, so the member stays here.
    const { error: confirmError, paymentIntent } = await stripe.confirmPayment({
      elements,
      redirect: "if_required",
    });
    if (confirmError) {
      setError(confirmError.message ?? WORDS.failedFallback);
      setSubmitting(false);
      return;
    }
    if (
      paymentIntent?.status === "succeeded" ||
      paymentIntent?.status === "processing"
    ) {
      // The webhook writes PAID, and a processing payment can still fail:
      // ask the server rather than assume.
      try {
        onOutcome({
          ...(await awaitPaid.mutateAsync({ invoiceId, since })),
          since,
        });
      } catch {
        onOutcome({ outcome: "pending", since });
      }
      return;
    }
    setError(WORDS.needsAuth);
    setSubmitting(false);
  }

  return (
    <form onSubmit={submit} className="fr:flex fr:flex-col fr:gap-4">
      <PaymentElement />
      {error ? (
        <p role="alert" className="fr:m-0 fr:text-label fr:text-bad">
          {error}
        </p>
      ) : null}
      <div className="fr:flex fr:justify-end">
        <Button
          type="submit"
          variant="main"
          unmet={stripe ? null : WORDS.preparing}
          pending={submitting}
        >
          {submitting ? WORDS.processing : WORDS.pay(amount)}
        </Button>
      </div>
    </form>
  );
}
