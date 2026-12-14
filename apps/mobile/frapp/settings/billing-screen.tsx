import { StyleSheet, Text, View } from "react-native";
import {
  PLAN_BILLING_WORDS as WORDS,
  subscriptionStatusLabel,
  subscriptionStatusSymbol,
  usePlanBilling,
  usePlanBillingAccess,
} from "@repo/hooks/plan-billing-settings";
import type { SettingsPageView } from "@repo/hooks";
import { useConnection } from "@/lib/connection/use-connection";
import { color, space, text } from "../theme";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { SETTINGS_LIST_TITLES } from "./settings-list";

/**
 * Settings › Chapter › Plan and billing on the phone (3F10, #7452): the
 * plan and its status, with a line saying the plan is managed on the web.
 * There is no checkout, payment, upgrade or Stripe portal control of any
 * kind here (paying outside the App Store is the owner's call). The words
 * and rules are web's page's (`apps/web/frapp/settings/billing-page.tsx`),
 * shared through `@repo/hooks/plan-billing-settings`. Dues and member
 * invoices have no front end (Paul, 2026-12-14, #7928).
 */
export function BillingScreen({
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
  return <OpenBillingScreen straight={straight} />;
}

function OpenBillingScreen({ straight }: { straight: boolean }) {
  const { isOffline } = useConnection();
  const plan = usePlanBilling(isOffline);
  return <PlanScreen plan={plan} straight={straight} />;
}

/**
 * Before the permission read answers, or for a viewer without
 * `billing:view`.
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
        <EmptyLine line={WORDS.cantOpen} />
      )}
    </Screen>
  );
}

type Plan = ReturnType<typeof usePlanBilling>;

function PlanScreen({ plan, straight }: { plan: Plan; straight: boolean }) {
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
            </Group>
            {/* A fact, not a row that looks pressable but does nothing
                (#7900): plan changes are the web dashboard's. */}
            <Text style={styles.footnote}>{WORDS.manageOnWebMeta}</Text>
            {plan.statusReadFailed ? (
              <Text style={styles.footnote}>{WORDS.statusReadFailed}</Text>
            ) : null}
          </View>
        )}
      </View>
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
