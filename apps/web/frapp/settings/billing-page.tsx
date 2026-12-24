"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  CHECKOUT_RETURN_WORDS,
  readCheckoutOutcome,
  useCheckoutReturn,
} from "@repo/hooks/checkout-return";
import {
  PLAN_BILLING_WORDS as WORDS,
  planMatrixModuleCount,
  planMatrixTitle,
  subscriptionStatusLabel,
  subscriptionStatusSymbol,
  useBillingInterval,
  usePlanBilling,
  usePlanChange,
  useStripeHandoff,
  type PlanAction,
  type StripeHandoff,
} from "@repo/hooks/plan-billing-settings";
import {
  FREE_MONTHS_WORDS as FREE_WORDS,
  freeMonthsRows,
  hasFreeMonths,
  useFreeMonths,
} from "@repo/hooks/free-months";
import type { PlanChange } from "@repo/hooks/use-billing";
import {
  BILLING_INTERVALS,
  FRAPP_TEAM_EMAIL,
  OFFLINE_WORD,
  type BillingInterval,
} from "@repo/validation";
import { useReplaceAddress } from "../shell/use-replace-address";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { useCopying } from "../ui/copy";
import { CopyWordsButton } from "../ui/copy-button";
import { Dialog, DialogCancel } from "../ui/dialog";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { errorToast } from "../ui/toast";
import { CancelPlanDialog } from "./cancel-plan-dialog";
import { BillingPlanTable } from "./billing-plan-table";
import { RowValue } from "./notifications-page";
import { settingMark } from "@repo/hooks/settings-search";
import { S } from "../ui/symbol";

/**
 * Settings › Chapter › Plan and billing in the new Frapp (3F10, #7452; Frapp
 * Pro, #8877): the plan with its one action, how the chapter will pay while
 * it can still pick, the plan table, receipts and canceling. The words and
 * rules are shared with the phone, which shows dates only, through
 * `@repo/hooks/plan-billing-settings`. Dues and member invoices have no front
 * end (Paul, 2026-12-14, #7928): the API keeps them, and they come back when
 * dues is built.
 *
 * Stripe's return (`/settings?tab=billing&checkout=…`) opens this page with
 * its `checkout` carried (`settings-old-links.ts`), and the page waits out
 * the webhook (#860, #7713; `useCheckoutReturn`). The plan's heading and
 * Cancel or close keep the element ids Search lands on (`plan-panel-heading`,
 * `plan-cancel-or-close`).
 */
export function BillingPage() {
  const { isOffline } = useNetwork();
  const plan = usePlanBilling(isOffline, true);
  const stripeReturn = useStripeReturn(plan.status);
  const [view, setView] = useState<"page" | "plan">("page");
  const [canceling, setCanceling] = useState(false);
  const handoff = useHandoff();
  // Said once the plan is read, so a council never sees a chapter's parts.
  const ofChapter = !plan.loading && !plan.council;
  const receipts = plan.canManage && plan.hasReceipts;
  const cancels = plan.canManage && plan.canCancel;
  const back = (
    <div>
      <LinkButton
        onClick={() => setView("page")}
        className="fr:inline-flex fr:items-center"
      >
        <S.back aria-hidden="true" className="fr:size-icon-small" />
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
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <section
        {...settingMark("plan")}
        className="fr:flex fr:flex-col fr:gap-2"
      >
        <SectionHeader title={WORDS.title} />
        <PlanRow plan={plan} stripeReturn={stripeReturn} handoff={handoff} />
      </section>
      {ofChapter ? <FreeMonthsSection /> : null}
      <section
        id="plan-cancel-or-close"
        {...settingMark("cancel-chapter")}
        className="fr:flex fr:flex-col fr:gap-1"
      >
        <SectionHeader title={WORDS.more} />
        {ofChapter || receipts || cancels ? (
          <Group>
            {ofChapter ? (
              <Row
                size="compact"
                title={planMatrixTitle(plan.onPaidPlan)}
                onOpen={() => setView("plan")}
                trailing={
                  <>
                    <RowValue>
                      {WORDS.modules(planMatrixModuleCount())}
                    </RowValue>
                    {opens}
                  </>
                }
              />
            ) : null}
            {receipts ? (
              <Row
                size="compact"
                title={WORDS.receipts}
                onOpen={() => handoff.go({ to: "portal" })}
                trailing={opens}
              />
            ) : null}
            {cancels ? (
              <Row
                size="compact"
                title={WORDS.cancelPlan}
                onOpen={() => setCanceling(true)}
                trailing={opens}
              />
            ) : null}
          </Group>
        ) : null}
        <p className="fr:m-0 fr:pt-2 fr:text-label fr:text-text-muted">
          {WORDS.closeBefore(plan.council)} {email}.
        </p>
      </section>
      {canceling ? (
        <CancelPlanDialog plan={plan} onClose={() => setCanceling(false)} />
      ) : null}
    </div>
  );
}

/** The link that brings a chapter in, and the free months it earned. */
function FreeMonthsSection() {
  const read = useFreeMonths(true);
  const copying = useCopying();
  const link = read.data?.link;
  const rows = read.data ? freeMonthsRows(read.data) : [];
  if (!hasFreeMonths(read)) return null;
  return (
    <section
      {...settingMark("bring-in-chapter")}
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader title={FREE_WORDS.title} />
      {read.data ? (
        <Group>
          {link ? (
            <Row
              title={FREE_WORDS.offer}
              trailing={
                <CopyWordsButton
                  label={FREE_WORDS.copyLink}
                  track="billing-page: copy bring-in link"
                  shown={copying.shownFor("link")}
                  onCopy={() =>
                    void copying.copy(
                      "link",
                      () => link,
                      "billing-page: copy bring-in link",
                    )
                  }
                />
              }
            />
          ) : null}
          {rows.map((row) => (
            <Row
              key={row.key}
              size="compact"
              title={row.title}
              trailing={<RowValue>{row.value}</RowValue>}
            />
          ))}
        </Group>
      ) : read.isError ? (
        <EmptyLine
          action={
            <LinkButton size="meta" onClick={() => void read.refetch()}>
              {WORDS.retry}
            </LinkButton>
          }
        >
          {FREE_WORDS.loadFailed}
        </EmptyLine>
      ) : (
        <Skeleton label={FREE_WORDS.loading}>
          <Group>
            <SkeletonRow lead="none" />
          </Group>
        </Skeleton>
      )}
    </section>
  );
}

const opens = (
  <S.open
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
  const replace = useReplaceAddress();
  const outcome = readCheckoutOutcome(params.get("checkout"));
  return {
    ...useCheckoutReturn(outcome, status),
    clear: () => {
      const query = new URLSearchParams(params.toString());
      query.delete("checkout");
      const search = query.toString();
      const href = search ? `${pathname}?${search}` : pathname;
      replace(href);
    },
  };
}

type StripeReturn = ReturnType<typeof useStripeReturn>;

/** Sends the browser to Stripe, or says why it couldn't. */
function useHandoff() {
  const stripe = useStripeHandoff();
  const go = async (to: StripeHandoff) => {
    if (stripe.pending) return;
    const result = await stripe.start(to, window.location.origin);
    if ("url" in result) window.location.assign(result.url);
    else errorToast({ line: result.failed, track: "billing-page: failed" });
  };
  return { pending: stripe.pending, go: (to: StripeHandoff) => void go(to) };
}

type Handoff = ReturnType<typeof useHandoff>;

/**
 * The plan: its name (the heading Search lands on), its status, the facts
 * that exist, and the one action its status calls for.
 */
function PlanRow({
  plan,
  stripeReturn,
  handoff,
}: {
  plan: Plan;
  stripeReturn: StripeReturn;
  handoff: Handoff;
}) {
  const pay = useBillingInterval(plan.choice?.saved ?? null);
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
            meta={plan.meta}
            wrap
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
                <PlanActionSlot
                  plan={plan}
                  action={plan.action}
                  handoff={handoff}
                  interval={pay.interval}
                />
              ) : null
            }
          />
          {plan.summer && (plan.canManage || plan.summer.taken) ? (
            <Row
              title={plan.summer.title}
              meta={plan.summer.meta}
              wrap
              trailing={
                plan.canManage ? (
                  <PlanChangeButton
                    plan={plan}
                    label={plan.summer.label}
                    change={plan.summer.change}
                    track="billing-page: summer off"
                  />
                ) : null
              }
            />
          ) : null}
          {plan.choice?.showCharge && !stripeReturn.awaiting ? (
            <Row
              title={WORDS.firstCharge}
              trailing={<RowValue>{plan.firstCharge(pay.interval)}</RowValue>}
            />
          ) : null}
          {plan.choice && plan.canManage && !stripeReturn.awaiting ? (
            <Row
              title={WORDS.pay}
              trailing={
                <Choice
                  label={WORDS.pay}
                  value={pay.interval}
                  onChange={(interval) => {
                    if (interval === pay.interval) return;
                    void pay.set(interval).then((line) => {
                      if (line)
                        errorToast({ line, track: "billing-page: interval" });
                    });
                  }}
                  options={BILLING_INTERVALS.map((value) => ({
                    value,
                    label: plan.payChoice(value),
                    disabled: plan.isOffline,
                  }))}
                />
              }
            />
          ) : null}
          {plan.contact ? (
            <Row
              title={WORDS.contact}
              trailing={<RowValue>{plan.contact}</RowValue>}
            />
          ) : null}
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
        <S.check
          aria-hidden="true"
          className="fr:size-icon-small fr:shrink-0"
        />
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
function PlanActionSlot({
  plan,
  action,
  handoff,
  interval,
}: {
  plan: Plan;
  action: PlanAction;
  handoff: Handoff;
  interval: BillingInterval;
}) {
  if (!plan.permissionsKnown) return null;
  if (!plan.canManage) {
    return action.ask ? <RowValue>{action.ask}</RowValue> : null;
  }
  const { to } = action;
  if (to.to === "keep") {
    return (
      <PlanChangeButton
        plan={plan}
        label={action.label}
        change={{ change: "keep" }}
        track="billing-page: keep plan"
      />
    );
  }
  if (to.to === "come_back" && to.free) {
    return (
      <PlanChangeButton
        plan={plan}
        label={action.label}
        change={{ change: "end_summer_off" }}
        track="billing-page: come back free"
      />
    );
  }
  if (to.to === "come_back") {
    return <ComeBackButton plan={plan} label={action.label} />;
  }
  return (
    <Button
      track="billing-page: action label"
      size="small"
      variant={action.main ? "main" : "quiet"}
      unmet={plan.isOffline ? OFFLINE_WORD : null}
      pending={handoff.pending}
      onClick={() =>
        handoff.go(to.to === "checkout" ? { to: "checkout", interval } : to)
      }
    >
      {action.label}
    </Button>
  );
}

/** One press that changes the plan in Frapp, with no trip to Stripe. */
function PlanChangeButton({
  plan,
  label,
  change,
  track,
}: {
  plan: Plan;
  label: string;
  change: PlanChange;
  track: string;
}) {
  const save = usePlanChange();
  return (
    <Button
      track={track}
      size="small"
      unmet={plan.isOffline ? OFFLINE_WORD : null}
      pending={save.pending !== null}
      onClick={() =>
        void save.make(change).then((line) => {
          if (line) errorToast({ line, track: "billing-page: change failed" });
        })
      }
    >
      {label}
    </Button>
  );
}

/** Coming back during the summer off is charged that day, so it asks first. */
function ComeBackButton({ plan, label }: { plan: Plan; label: string }) {
  const save = usePlanChange();
  const [asking, setAsking] = useState(false);
  const busy = save.pending !== null;
  const pay = async () => {
    const line = await save.make({ change: "end_summer_off", pay_today: true });
    if (line) errorToast({ line, track: "billing-page: come back failed" });
    else setAsking(false);
  };
  return (
    <>
      <Button
        track="billing-page: come back"
        size="small"
        unmet={plan.isOffline ? OFFLINE_WORD : null}
        onClick={() => setAsking(true)}
      >
        {label}
      </Button>
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        busy={busy}
        title={WORDS.comeBackAsk}
        line={WORDS.chargedToday(plan.comeBackPrice)}
        actions={
          <>
            <DialogCancel disabled={busy} />
            <Button
              variant="main"
              track="billing-page: come back pay"
              pending={busy}
              onClick={() => void pay()}
            >
              {WORDS.payNow(plan.comeBackPrice)}
            </Button>
          </>
        }
      />
    </>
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
