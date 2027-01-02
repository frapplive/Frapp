"use client";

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
import type { SettingsPageView } from "@repo/hooks";
import {
  BILLING_INTERVALS,
  FRAPP_TEAM_EMAIL,
  OFFLINE_WORD,
  type BillingInterval,
} from "@repo/validation";
import {
  usePathname,
  useRouter,
  useSearchParams,
} from "@repo/ui/web/page-move";
import { useNetwork } from "@/lib/providers/network-provider";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Button } from "@repo/ui/web/button";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { Group } from "@repo/ui/web/group";
import { Row, RowArrow, RowValue } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Choice } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { errorToast } from "@repo/ui/web/toast";
import { CancelPlanDialog } from "./cancel-plan-dialog";
import { BillingPlanTable } from "./billing-plan-table";
import { settingMark } from "@repo/hooks/settings-search";
import { Symbol } from "@repo/ui/web/symbol";
import { useCopying } from "@repo/ui/web/copy";
import { CopyWordsButton } from "@repo/ui/web/copy-button";
import { openInTab } from "../ui/open-in-tab";
import { TwoColumns } from "../ui/two-columns";
import { useLevels } from "./use-levels";
import { SkeletonSection } from "./skeleton-section";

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
export function BillingPage({ view }: { view?: SettingsPageView }) {
  const { isOffline } = useNetwork();
  const plan = usePlanBilling(isOffline, true);
  const stripeReturn = useStripeReturn(plan.status);
  const levels = useLevels();
  const [canceling, setCanceling] = useState(false);
  const handoff = useHandoff();
  const ofChapter = !plan.council;
  const receipts = plan.canManage && plan.hasReceipts;
  const cancels = plan.canManage && plan.canCancel;
  const back = (
    <div>
      <LinkButton
        label={WORDS.title}
        symbol="back"
        onClick={() => levels.back()}
      />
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
    <>
      <TwoColumns
        coming={plan.loading}
        first={
          <section
            {...settingMark("plan")}
            className="fr:flex fr:flex-col fr:gap-1"
          >
            <SectionHeader title={WORDS.title} />
            <PlanRow
              plan={plan}
              stripeReturn={stripeReturn}
              handoff={handoff}
            />
          </section>
        }
        side={
          plan.loading ? (
            <SkeletonSection />
          ) : (
            <>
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
                        onOpen={() => levels.open("plan")}
                        value={WORDS.modules(planMatrixModuleCount())}
                      />
                    ) : null}
                    {receipts ? (
                      <Row
                        size="compact"
                        title={WORDS.receipts}
                        onOpen={handoff.openReceipts}
                        trailing={<RowArrow />}
                      />
                    ) : null}
                    {cancels ? (
                      <Row
                        size="compact"
                        title={WORDS.cancelPlan}
                        onOpen={() => setCanceling(true)}
                        trailing={<RowArrow />}
                      />
                    ) : null}
                  </Group>
                ) : null}
                <p className="fr:m-0 fr:pt-2 fr:text-label fr:text-text-muted">
                  {WORDS.closeBefore(plan.council)} {email}.
                </p>
              </section>
            </>
          )
        }
      />
      {canceling ? (
        <CancelPlanDialog plan={plan} onClose={() => setCanceling(false)} />
      ) : null}
    </>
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
          line={FREE_WORDS.loadFailed}
          action={
            <LinkButton
              label={WORDS.retry}
              size="meta"
              onClick={() => void read.refetch()}
            />
          }
        />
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
      router.replace(href);
    },
  };
}

type StripeReturn = ReturnType<typeof useStripeReturn>;

/**
 * Sends the browser to Stripe, or says why it couldn't. Paying goes in this
 * tab, which Stripe sends back; receipts open in one of their own.
 */
function useHandoff() {
  const stripe = useStripeHandoff();
  const linkTo = async (to: StripeHandoff): Promise<string> => {
    const result = await stripe.start(to, window.location.origin);
    if ("url" in result) return result.url;
    throw new Error(result.failed);
  };
  const failed = (error: Error) =>
    errorToast({ line: error.message, track: "billing-page: failed" });
  return {
    pending: stripe.pending,
    go: (to: StripeHandoff) => {
      if (stripe.pending) return;
      void linkTo(to)
        .then((url) => window.location.assign(url))
        .catch(failed);
    },
    openReceipts: () => {
      if (stripe.pending) return;
      void openInTab(() => linkTo({ to: "portal" })).catch(failed);
    },
  };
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
                    label={CHECKOUT_RETURN_WORDS.checkAgain}
                    size="small"
                    variant="quiet"
                    onClick={stripeReturn.recheck}
                  />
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
          line={WORDS.statusReadFailed}
          action={
            <LinkButton
              label={WORDS.retry}
              size="meta"
              onClick={plan.retryStatus}
            />
          }
        />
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
      <div role="status">
        <EmptyLine
          line={CHECKOUT_RETURN_WORDS.notConfirmed}
          action={
            <LinkButton
              label={CHECKOUT_RETURN_WORDS.notPaid}
              onClick={stripeReturn.clear}
            />
          }
        />
      </div>
    ) : (
      <div role="status">
        <EmptyLine line={stripeReturn.waitLine} />
      </div>
    );
  }
  if (stripeReturn.cleared) {
    return (
      <p
        role="status"
        className="fr:m-0 fr:flex fr:items-center fr:gap-2 fr:px-control-inset fr:py-3.5 fr:text-label fr:font-semibold fr:text-ok"
      >
        <Symbol name="check" size="small" />
        {CHECKOUT_RETURN_WORDS.cleared}
      </p>
    );
  }
  return stripeReturn.cancelled ? (
    <EmptyLine line={CHECKOUT_RETURN_WORDS.cancelled} />
  ) : null;
}

/**
 * The action for a viewer with `billing:manage`; "Ask an officer" for one
 * without, where something is blocked; nothing until permissions are read.
 * Blocking for its whole life, and never optimistic: the status only ever
 * says what the last read said.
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
      label={action.label}
      track="billing-page: action label"
      size="small"
      variant={action.main ? "main" : "quiet"}
      unmet={plan.isOffline ? OFFLINE_WORD : null}
      pending={handoff.pending}
      onClick={() =>
        handoff.go(to.to === "checkout" ? { to: "checkout", interval } : to)
      }
    />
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
      label={label}
      track={track}
      size="small"
      unmet={plan.isOffline ? OFFLINE_WORD : null}
      pending={save.pending !== null}
      onClick={() =>
        void save.make(change).then((line) => {
          if (line) errorToast({ line, track: "billing-page: change failed" });
        })
      }
    />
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
        label={label}
        track="billing-page: come back"
        size="small"
        unmet={plan.isOffline ? OFFLINE_WORD : null}
        onClick={() => setAsking(true)}
      />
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
              label={WORDS.payNow(plan.comeBackPrice)}
              variant="main"
              track="billing-page: come back pay"
              pending={busy}
              onClick={() => void pay()}
            />
          </>
        }
      />
    </>
  );
}

const email = (
  <a
    {...pressAttributes("billing-page: email Frapp")}
    href={`mailto:${FRAPP_TEAM_EMAIL}`}
    className={`fr:font-semibold fr:text-accent-text fr:hover:underline ${FOCUS_CLASS}`}
  >
    {FRAPP_TEAM_EMAIL}
  </a>
);
