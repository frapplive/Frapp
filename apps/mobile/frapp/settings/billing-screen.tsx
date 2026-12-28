import { StyleSheet, View } from "react-native";
import {
  FREE_MONTHS_WORDS as FREE_WORDS,
  freeMonthsRows,
  hasFreeMonths,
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
import { space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Header } from "../ui/header";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { shareLink } from "../ui/share-link";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { StatusSymbol } from "@repo/ui/phone/word-mark";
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
      bar={{ backTo: straight ? undefined : SETTINGS_LIST_TITLES.chapter }}

      header={<Header title={WORDS.title} />}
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
      bar={{ backTo: straight ? undefined : SETTINGS_LIST_TITLES.chapter }}

      header={<Header title={WORDS.title} />}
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
                title={plan.name}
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
  if (!hasFreeMonths(read)) return null;
  return (
    <View>
      <SectionHeader title={FREE_WORDS.title} />
      {read.data ? (
        <Group>
          {link ? (
            <Row
              setting="bring-in-chapter"
              title={FREE_WORDS.offer}
              trailing={
                <Button
                  size="small"
                  variant="quiet"
                  label={FREE_WORDS.share}
                  onPress={() => shareLink(link, FREE_WORDS.shareFailed)}
                />
              }
            />
          ) : null}
          {rows.map((row) => (
            <Row key={row.key} title={row.title} meta={row.value} wrap />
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
