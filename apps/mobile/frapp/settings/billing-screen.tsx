import { Platform, Share, StyleSheet, View } from "react-native";
import { failureLine } from "@repo/hooks/error-copy";
import {
  FREE_MONTHS_WORDS as FREE_WORDS,
  freeMonthsRows,
  useFreeMonths,
} from "@repo/hooks/free-months";
import {
  PLAN_BILLING_WORDS as WORDS,
  subscriptionStatusLabel,
  subscriptionStatusSymbol,
  usePlanBilling,
  usePlanBillingAccess,
} from "@repo/hooks/plan-billing-settings";
import type { SettingsPageView } from "@repo/hooks";
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "../theme";
import { Button } from "../ui/button";
import { Header } from "../ui/header";
import { Group, Row, GroupNote } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { errorToast } from "../ui/toast";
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
  const plan = usePlanBilling(isOffline, false);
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
                title={plan.name === WORDS.pro ? WORDS.proOnPhone : plan.name}
                meta={plan.meta}
              />
              {plan.contact ? (
                <Row title={WORDS.contact} meta={plan.contact} />
              ) : null}
            </Group>
            {/* A fact, not a row that looks pressable but does nothing
                (#7900): plan changes are the web dashboard's. */}
            <GroupNote>{WORDS.manageOnWebMeta}</GroupNote>
            {plan.statusReadFailed ? (
              <GroupNote>{WORDS.statusReadFailed}</GroupNote>
            ) : null}
          </View>
        )}
        {plan.loading || plan.council ? null : <FreeMonthsSection />}
      </View>
    </Screen>
  );
}

/** The link that brings a chapter in, and the free months it earned. */
function FreeMonthsSection() {
  const read = useFreeMonths(true);
  const link = read.data?.link;
  const rows = read.data ? freeMonthsRows(read.data) : [];
  if (read.data && !link && rows.length === 0) return null;
  return (
    <View>
      <SectionHeader title={FREE_WORDS.title} />
      {read.data ? (
        <Group>
          {link ? (
            <Row
              title={FREE_WORDS.offer}
              trailing={
                <Button
                  size="small"
                  variant="quiet"
                  label={FREE_WORDS.share}
                  onPress={() =>
                    // iOS shares `url` as the link; Android only `message`.
                    void Share.share(
                      Platform.OS === "ios" ? { url: link } : { message: link },
                    ).catch((error: unknown) =>
                      errorToast({
                        line: failureLine(error, FREE_WORDS.shareFailed),
                      }),
                    )
                  }
                />
              }
            />
          ) : null}
          {rows.map((row) => (
            <Row
              key={row.key}
              title={row.title}
              meta={row.meta ? `${row.value} · ${row.meta}` : row.value}
            />
          ))}
        </Group>
      ) : read.isError ? (
        <ErrorCard
          title={FREE_WORDS.loadFailed}
          onRetry={() => void read.refetch()}
          retrying={read.isFetching}
        />
      ) : (
        <Skeleton label={FREE_WORDS.loading}>
          <Group>
            <SkeletonRow lead="none" />
          </Group>
        </Skeleton>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
});
