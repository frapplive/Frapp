import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  INVOICE_ACTION_WORDS as ACTIONS,
  INVOICE_MOVE_STATUS,
  invoiceMoves,
  type InvoiceMove,
} from "@repo/hooks/invoice-settings";
import {
  INVOICE_LIST_WORDS,
  PLAN_BILLING_WORDS as WORDS,
  filterInvoices,
  formatInvoiceAmount,
  invoiceMeta,
  invoiceStatusSymbol,
  invoiceStatusWord,
  subscriptionStatusLabel,
  subscriptionStatusSymbol,
  useBillingInvoices,
  usePlanBilling,
  usePlanBillingAccess,
  type BillingInvoice,
} from "@repo/hooks/plan-billing-settings";
import { useMyPermissions, type SettingsPageView } from "@repo/hooks";
import { duesAccess } from "@repo/hooks/dues-settings";
import { STATUS_LABELS, moreLabel } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space, text } from "../theme";
import { Header } from "../ui/header";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Symbol, type SymbolName } from "../ui/symbol";
import { toast } from "../ui/toast";
import { BillingDues } from "./billing-dues";
import { ConfirmDelete } from "./roles-parts";
import { SETTINGS_LIST_TITLES } from "./settings-list";

/**
 * Settings › Chapter › Plan and billing on the phone (3F10, #7452): the
 * plan, its status and the member invoices, with a line saying the plan is
 * managed on the web. There is no checkout, payment, upgrade or Stripe
 * portal control of any kind here (paying outside the App Store is the
 * owner's call). The invoices have no New invoice and no Pay yet (#7916;
 * today's phone pays a member's own through Stripe's sheet); an
 * officer's Send, Mark paid and Void are each row's ⋯ and long press, as
 * web's row menu (#7900). The words and rules are web's
 * page's (`apps/web/frapp/settings/billing-page.tsx`), shared through
 * `@repo/hooks/plan-billing-settings`; dues stays beta-off, and while it is
 * the invoices row and its screen stay away.
 */
export function BillingScreen({
  view,
  straight = false,
}: {
  view?: SettingsPageView;
  item?: string;
  /** Opened in its list's place: back names no list. */
  straight?: boolean;
}) {
  const access = usePlanBillingAccess();
  // Without `billing:view` the screen says so and reads nothing.
  if (access !== "open") {
    return <ClosedScreen pending={access === "pending"} straight={straight} />;
  }
  return <OpenBillingScreen view={view} straight={straight} />;
}

function OpenBillingScreen({
  view,
  straight,
}: {
  view?: SettingsPageView;
  straight: boolean;
}) {
  const { isOffline } = useConnection();
  const plan = usePlanBilling(isOffline);
  return view === "invoices" && plan.duesOn ? (
    <InvoicesScreen />
  ) : (
    <PlanScreen plan={plan} straight={straight} />
  );
}

/**
 * Before the permission read answers, or for a viewer without
 * `billing:view`. One who reads the chapter's config still gets Dues, as on
 * web, where the page draws it for them (#7900).
 */
function ClosedScreen({
  pending,
  straight,
}: {
  pending: boolean;
  straight: boolean;
}) {
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={straight ? undefined : SETTINGS_LIST_TITLES.chapter}
          title={WORDS.title}
        />
      }
    >
      {pending ? (
        <Skeleton label={WORDS.loading}>
          <Group>
            <SkeletonRow lead="thing" />
          </Group>
        </Skeleton>
      ) : (
        <ClosedBody />
      )}
    </Screen>
  );
}

function ClosedBody() {
  const permissions = useMyPermissions().data?.permissions;
  return duesAccess(Array.isArray(permissions) ? permissions : []).reads ? (
    <BillingDues />
  ) : (
    <EmptyLine line={WORDS.cantOpen} />
  );
}

type Plan = ReturnType<typeof usePlanBilling>;

const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

function PlanScreen({ plan, straight }: { plan: Plan; straight: boolean }) {
  const open = useShellNav();
  const label = subscriptionStatusLabel(plan.shownStatus);
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={straight ? undefined : SETTINGS_LIST_TITLES.chapter}
          title={WORDS.title}
        />
      }
    >
      <View style={styles.groups}>
        {plan.banner ? <Text style={styles.banner}>{plan.banner}</Text> : null}
        {plan.loading ? (
          <Skeleton label={WORDS.loading}>
            <Group>
              <SkeletonRow lead="thing" />
            </Group>
          </Skeleton>
        ) : plan.failed ? (
          <ErrorCard
            title={WORDS.loadFailed}
            onRetry={plan.retry}
            retrying={plan.retrying}
          />
        ) : (
          <View>
            <Group>
              <Row
                setting="plan"
                lead={
                  <StatusSymbol
                    status={subscriptionStatusSymbol(plan.shownStatus)}
                    word={label}
                  />
                }
                title={plan.name}
                meta={[label, plan.meta].filter(Boolean).join(" · ")}
              />
              {plan.duesOn ? (
                <Row
                  size="compact"
                  setting="chapter-invoices"
                  title={WORDS.invoices}
                  trailing={opens}
                  meta={
                    plan.openInvoices !== null
                      ? WORDS.openInvoices(plan.openInvoices)
                      : undefined
                  }
                  onOpen={() =>
                    open(
                      settingsPageRoute(
                        { id: "billing" },
                        { view: "invoices" },
                      ),
                    )
                  }
                />
              ) : null}
            </Group>
            {/* A fact, not a row that looks pressable but does nothing
                (#7900): plan changes are the web dashboard's. */}
            <Text style={styles.footnote}>{WORDS.manageOnWebMeta}</Text>
            {plan.statusReadFailed ? (
              <Text style={styles.footnote}>{WORDS.statusReadFailed}</Text>
            ) : null}
          </View>
        )}
        <BillingDues />
      </View>
    </Screen>
  );
}

const MOVE_SYMBOLS: Readonly<Record<InvoiceMove, SymbolName>> = {
  send: "messages",
  markPaid: "done",
  void: "absent",
};

const MOVE_WORDS: Readonly<Record<InvoiceMove, string>> = {
  send: ACTIONS.send,
  markPaid: ACTIONS.markPaid,
  void: ACTIONS.void,
};

/**
 * The member invoices (web's `apps/web/frapp/settings/billing-invoices.tsx`):
 * to read for a `billing:view` holder, and for `billing:manage` each row's
 * ⋯ and long press hold Send on a draft, Mark paid then Void (red, after a
 * line, asked first) on an open one. No Pay and no New invoice here.
 */
function InvoicesScreen() {
  const list = useBillingInvoices();
  const { hold } = usePaidWriteHold();
  const [voiding, setVoiding] = useState<BillingInvoice | null>(null);
  // Newest first, as web's list.
  const shown = filterInvoices(list.invoices, {
    search: "",
    filter: "all",
    overdueIds: list.overdueIds,
    nameOf: list.nameOf,
  });
  const move = (invoice: BillingInvoice, next: InvoiceMove) => {
    list
      .move(invoice, INVOICE_MOVE_STATUS[next])
      .then((line) => toast({ line }))
      .catch((error: Error) => toast({ line: error.message }));
  };
  const entriesFor = (invoice: BillingInvoice): MenuEntry[] => {
    const moving = list.transitioningId === invoice.id;
    const entries: MenuEntry[] = [];
    for (const kind of invoiceMoves(invoice, list.canManage)) {
      if (kind === "void") entries.push("separator");
      entries.push({
        label: MOVE_WORDS[kind],
        icon: MOVE_SYMBOLS[kind],
        danger: kind === "void",
        disabled: Boolean(hold) || moving,
        detail: hold ?? undefined,
        onSelect: () =>
          kind === "void" ? setVoiding(invoice) : move(invoice, kind),
      });
    }
    return entries;
  };
  return (
    <Screen
      header={
        <Header lead="back" backTo={WORDS.title} title={WORDS.invoices} />
      }
    >
      <View>
        <SectionHeader
          title={WORDS.invoices}
          count={
            list.status === "ready"
              ? INVOICE_LIST_WORDS.counts(
                  list.openCount,
                  list.overdueCount,
                  list.paidCount,
                )
              : undefined
          }
        />
        {list.status === "loading" ? (
          <Skeleton label={INVOICE_LIST_WORDS.loading}>
            <Group>
              <SkeletonRow lead="thing" />
              <SkeletonRow lead="thing" />
            </Group>
          </Skeleton>
        ) : list.status === "error" ? (
          <ErrorCard
            title={INVOICE_LIST_WORDS.loadFailed}
            error={list.error}
            onRetry={list.retry}
            retrying={list.retrying}
          />
        ) : shown.length === 0 ? (
          <EmptyLine
            line={
              list.canManage
                ? INVOICE_LIST_WORDS.empty
                : INVOICE_LIST_WORDS.emptyMember
            }
          />
        ) : (
          <Group>
            {shown.map((invoice) => {
              const overdue = list.overdueIds.has(invoice.id);
              const entries = entriesFor(invoice);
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
                    formatInvoiceAmount(invoice.amount),
                    invoiceStatusWord(invoice.status),
                    overdue ? STATUS_LABELS.invoice.OVERDUE : null,
                    invoiceMeta(
                      invoice,
                      list.canManage ? list.nameOf(invoice.user_id) : null,
                    ),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  menu={entries.length > 0 ? entries : undefined}
                  trailing={
                    entries.length > 0 ? (
                      <MoreMenu
                        size="base"
                        label={moreLabel(invoice.title)}
                        entries={entries}
                      />
                    ) : undefined
                  }
                />
              );
            })}
          </Group>
        )}
      </View>
      <ConfirmDelete
        open={voiding !== null}
        onClose={() => setVoiding(null)}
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  banner: {
    ...text("label"),
    color: color.bad,
    paddingHorizontal: space[1],
  },
  footnote: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
    marginTop: space[1],
  },
});
