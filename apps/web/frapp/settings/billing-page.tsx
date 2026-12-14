"use client";

import { Check, ChevronLeft, ChevronRight, CircleAlert } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  CHECKOUT_RETURN_WORDS,
  readCheckoutOutcome,
  useCheckoutReturn,
} from "@repo/hooks/checkout-return";
import {
  FRAPP_TEAM_EMAIL,
  PLAN_BILLING_WORDS as WORDS,
  planMatrixModuleCount,
  planMatrixTitle,
  subscriptionStatusLabel,
  subscriptionStatusSymbol,
  usePlanBilling,
  useStripeHandoff,
  type PlanAction,
} from "@repo/hooks/plan-billing-settings";
import type { SettingsPageView, SettingsPagesContext } from "@repo/hooks";
import { CHAT_CARD_WORDS } from "@repo/validation";
import { goWithinPage } from "@/lib/address/address";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { toast } from "../ui/toast";
import { BillingDues } from "./billing-dues";
import { BillingInvoices } from "./billing-invoices";
import { BillingPlanTable } from "./billing-plan-table";
import { RowValue } from "./notifications-page";
import { settingMark } from "@repo/hooks/settings-search";

/**
 * Settings › Chapter › Plan and billing in the new Frapp (3F10, #7452): the
 * plan with its status and its one Stripe action, the rows that open the
 * plan table and the member invoices, and Cancel or close. The owner's
 * decision: the screens move and no billing behaviour changes, so every
 * rule, call and word is today's page's (`apps/web/components/billing/`),
 * shared with the phone through `@repo/hooks/plan-billing-settings`. Dues
 * stays beta-off, and while it is the invoices row and its list stay away,
 * as today.
 *
 * The Stripe calls send what today's sends, return addresses included.
 * Stripe's return (`/settings?tab=billing&checkout=…`) opens this page with
 * its `checkout` carried (`settings-old-links.ts`), and the page waits out
 * the webhook as today's does (#860, #7713; `useCheckoutReturn`). The
 * plan's heading and Cancel or close keep the element ids Search lands on
 * (`plan-panel-heading`, `plan-cancel-or-close`).
 */
export function BillingPage({
  view: opened,
}: {
  context?: SettingsPagesContext;
  view?: SettingsPageView;
  item?: string;
}) {
  const { isOffline } = useNetwork();
  const plan = usePlanBilling(isOffline);
  const stripeReturn = useStripeReturn(plan.status);
  const [view, setView] = useState<"page" | "plan" | "invoices">(
    opened === "invoices" ? "invoices" : "page",
  );
  const back = (
    <div>
      <LinkButton
        onClick={() => setView("page")}
        className="fr:inline-flex fr:items-center"
      >
        <ChevronLeft aria-hidden="true" className="fr:size-icon-small" />
        {WORDS.title}
      </LinkButton>
    </div>
  );
  if (view === "plan") {
    return (
      <section className="fr:flex fr:flex-col fr:gap-4">
        {back}
        <BillingPlanTable onPaidPlan={plan.onPaidPlan} />
      </section>
    );
  }
  // While dues is beta-off the list isn't there: a link to it opens the page.
  if (view === "invoices" && plan.duesOn) {
    return (
      <section className="fr:flex fr:flex-col fr:gap-4">
        {back}
        <BillingInvoices />
      </section>
    );
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <section
        {...settingMark("plan")}
        className="fr:flex fr:flex-col fr:gap-2"
      >
        <SectionHeader title={WORDS.title} />
        {plan.banner ? <LapseBanner line={plan.banner} /> : null}
        <PlanRow plan={plan} stripeReturn={stripeReturn} />
      </section>
      <section className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={WORDS.planDetails} />
        <Group>
          <Row
            size="compact"
            title={planMatrixTitle(plan.onPaidPlan)}
            onOpen={() => setView("plan")}
            trailing={
              <>
                <RowValue>{WORDS.modules(planMatrixModuleCount())}</RowValue>
                {opens}
              </>
            }
          />
          {plan.duesOn ? (
            <Row
              size="compact"
              setting="chapter-invoices"
              title={WORDS.invoices}
              onOpen={() => setView("invoices")}
              trailing={
                <>
                  {plan.openInvoices !== null ? (
                    <RowValue>{WORDS.openInvoices(plan.openInvoices)}</RowValue>
                  ) : null}
                  {opens}
                </>
              }
            />
          ) : null}
        </Group>
      </section>
      <BillingDues />
      <CancelOrClose cancel={plan.cancel} />
    </div>
  );
}

const opens = (
  <ChevronRight
    aria-hidden="true"
    className="fr:size-icon-small fr:text-text-faint"
  />
);

type Plan = ReturnType<typeof usePlanBilling>;

/**
 * Stripe's return as this page reads it off the address (`?checkout=`), live
 * as today's page reads it, and never stripped on its own, as today's never
 * is: "I haven't paid yet" is how someone who never paid clears a stale
 * marker, and it takes `checkout` off the address in place.
 */
function useStripeReturn(status: Plan["status"]) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const outcome = readCheckoutOutcome(params.get("checkout"));
  return {
    ...useCheckoutReturn(outcome, status),
    clear: () => {
      const query = new URLSearchParams(params.toString());
      query.delete("checkout");
      const search = query.toString();
      const href = search ? `${pathname}?${search}` : pathname;
      if (!goWithinPage(href, "replace")) router.replace(href);
    },
  };
}

type StripeReturn = ReturnType<typeof useStripeReturn>;

/** One line at the top of this page only, while the chapter is lapsed. */
function LapseBanner({ line }: { line: string }) {
  // Not a live region: it is present whenever the chapter is lapsed, and
  // never announces a change.
  return (
    <p className="fr:m-0 fr:flex fr:items-center fr:gap-2 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3 fr:text-label fr:text-bad">
      <CircleAlert aria-hidden="true" className="fr:size-icon fr:shrink-0" />
      {line}
    </p>
  );
}

/**
 * The plan: its name (the heading Search lands on), its status, the facts
 * that exist, and the one action its status calls for.
 */
function PlanRow({
  plan,
  stripeReturn,
}: {
  plan: Plan;
  stripeReturn: StripeReturn;
}) {
  if (plan.loading) {
    return (
      <Skeleton label={WORDS.loading}>
        <Group>
          <SkeletonRow lead="thing" />
        </Group>
      </Skeleton>
    );
  }
  if (plan.failed) {
    return (
      <ErrorCard
        title={WORDS.loadFailed}
        onRetry={plan.retry}
        retrying={plan.retrying}
      />
    );
  }
  const label = subscriptionStatusLabel(plan.shownStatus);
  return (
    <>
      <section aria-labelledby="plan-panel-heading">
        <Group>
          <Row
            lead={
              <StatusSymbol
                status={subscriptionStatusSymbol(plan.shownStatus)}
                word={label}
              />
            }
            title={<span id="plan-panel-heading">{plan.name}</span>}
            meta={[label, plan.meta].filter(Boolean).join(" · ")}
            trailing={
              stripeReturn.awaiting ? (
                stripeReturn.exhausted ? (
                  <Button
                    size="small"
                    variant="quiet"
                    onClick={stripeReturn.recheck}
                  >
                    {CHECKOUT_RETURN_WORDS.checkAgain}
                  </Button>
                ) : null
              ) : plan.action ? (
                <PlanActionSlot plan={plan} action={plan.action} />
              ) : null
            }
          />
        </Group>
      </section>
      <StripeReturnLine stripeReturn={stripeReturn} />
      {plan.statusReadFailed ? (
        <EmptyLine
          action={
            <LinkButton size="meta" onClick={plan.retryStatus}>
              {WORDS.retry}
            </LinkButton>
          }
        >
          {WORDS.statusReadFailed}
        </EmptyLine>
      ) : null}
    </>
  );
}

/**
 * What Stripe's return says under the plan (#860): the wait, in grey text in
 * place of the plan's action while the webhook is awaited; once the bounded
 * poll runs out, that Stripe hasn't confirmed, with no checkout button (a
 * second attempt here would bill twice, and only its absence prevents it);
 * "Payment cleared" once the status flips; and a cancelled checkout's line.
 */
function StripeReturnLine({ stripeReturn }: { stripeReturn: StripeReturn }) {
  if (stripeReturn.awaiting) {
    return stripeReturn.exhausted ? (
      <EmptyLine
        action={
          <LinkButton onClick={stripeReturn.clear}>
            {CHECKOUT_RETURN_WORDS.notPaid}
          </LinkButton>
        }
      >
        <span role="status">{CHECKOUT_RETURN_WORDS.notConfirmed}</span>
      </EmptyLine>
    ) : (
      <EmptyLine>
        <span role="status">{stripeReturn.waitLine}</span>
      </EmptyLine>
    );
  }
  if (stripeReturn.cleared) {
    return (
      <p
        role="status"
        className="fr:m-0 fr:flex fr:items-center fr:gap-2 fr:px-control-inset fr:py-3.5 fr:text-label fr:font-semibold fr:text-ok"
      >
        <Check aria-hidden="true" className="fr:size-icon-small fr:shrink-0" />
        {CHECKOUT_RETURN_WORDS.cleared}
      </p>
    );
  }
  return stripeReturn.cancelled ? (
    <EmptyLine>{CHECKOUT_RETURN_WORDS.cancelled}</EmptyLine>
  ) : null;
}

/**
 * The action for a viewer with `billing:manage`; "Ask an officer" for one
 * without, where something is blocked; nothing until permissions are read.
 * Blocking for its whole life, and never optimistic: the status only ever
 * says what the chapter record says.
 */
function PlanActionSlot({ plan, action }: { plan: Plan; action: PlanAction }) {
  const stripe = useStripeHandoff();
  if (!plan.permissionsKnown) return null;
  if (!plan.canManage) {
    return action.ask ? <RowValue>{action.ask}</RowValue> : null;
  }
  const run = async () => {
    const result = await stripe.start(action.kind, window.location.origin);
    if ("url" in result) window.location.assign(result.url);
    else toast({ line: result.failed });
  };
  return (
    <Button
      size="small"
      variant={action.main ? "main" : "quiet"}
      unmet={plan.isOffline ? CHAT_CARD_WORDS.offline : null}
      pending={stripe.pending}
      onClick={() => void run()}
    >
      {action.label}
    </Button>
  );
}

const email = (
  <a
    href={`mailto:${FRAPP_TEAM_EMAIL}`}
    className="fr:font-semibold fr:text-accent-text fr:hover:underline"
  >
    {FRAPP_TEAM_EMAIL}
  </a>
);

/** How to stop paying and how to close the chapter: prose, never a button. */
function CancelOrClose({ cancel }: { cancel: Plan["cancel"] }) {
  let first: ReactNode = null;
  if (cancel.kind === "nothing") first = WORDS.nothingToCancel;
  else if (cancel.kind === "stripe") first = cancel.line;
  else if (cancel.kind === "frapp")
    first = (
      <>
        {WORDS.frappTurnedOn} {email}.
      </>
    );
  return (
    <section
      id="plan-cancel-or-close"
      {...settingMark("cancel-chapter")}
      className="fr:flex fr:flex-col fr:gap-2"
    >
      <SectionHeader title={WORDS.cancelTitle} />
      {cancel.kind === "loading" ? (
        <SkeletonLine width="long" size="meta" />
      ) : first ? (
        <p className="fr:m-0 fr:text-label fr:text-text-muted">{first}</p>
      ) : null}
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        {WORDS.closeBefore} {email}. {WORDS.closeAfter}
      </p>
    </section>
  );
}
