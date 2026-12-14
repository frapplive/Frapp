import { StyleSheet, View } from "react-native";
import {
  DUES_CADENCE_OPTIONS,
  DUES_COUNT_BOUNDS,
  DUES_WORDS as WORDS,
  acceptsDollars,
  dollarsDraft,
  dollarsFact,
  duesAmountFields,
  duesAmountMaxCents,
  parseDollars,
  useDuesSettings,
  type DuesCadence,
} from "@repo/hooks/dues-settings";
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "../theme";
import { LockedValue } from "../ui/locked";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { SavedField, SavedNumberRow } from "./saved-field";
import { settingTestId } from "@repo/hooks/settings-search";

/**
 * Plan and billing › Dues on the phone (#7900), mirroring web's
 * `apps/web/frapp/settings/billing-dues.tsx`: the same fields, words, order
 * and gates, from `@repo/hooks/dues-settings`. Drawn for a viewer the config
 * read serves (`chapter-config:view`); without `chapter-config:manage`, or
 * while dues is off for the beta, every value is a fact with a lock.
 */
export function BillingDues() {
  const { isOffline } = useConnection();
  const dues = useDuesSettings();
  if (!dues.access.reads) return null;
  return (
    <View testID={settingTestId("dues-amounts")} style={styles.section}>
      <SectionHeader title={WORDS.title} />
      <DuesBody dues={dues} isOffline={isOffline} />
    </View>
  );
}

type Dues = ReturnType<typeof useDuesSettings>;

function DuesBody({ dues, isOffline }: { dues: Dues; isOffline: boolean }) {
  if (dues.query.isError && !dues.query.data) {
    return (
      <ErrorCard
        title={WORDS.loadFailed}
        error={dues.query.error}
        onRetry={() => void dues.query.refetch()}
        retrying={dues.query.isFetching}
      />
    );
  }
  if (!dues.query.data) {
    return (
      <Skeleton label={WORDS.loading}>
        <Group>
          <SkeletonRow lead="none" size="base" />
          <SkeletonRow lead="none" size="base" />
          <SkeletonRow lead="none" size="base" />
        </Group>
      </Skeleton>
    );
  }
  const { locked, dues: config } = dues;
  const disabled = isOffline || dues.pending;
  const cadence =
    DUES_CADENCE_OPTIONS.find((option) => option.value === config.cadence) ??
    DUES_CADENCE_OPTIONS[0]!;
  const sayFailure = (landed: true | string) => {
    if (landed !== true) toast({ line: landed });
  };
  return (
    <View style={styles.body}>
      <Group>
        <Row
          title={WORDS.cadence}
          trailing={
            locked ? (
              <LockedValue why={locked}>{cadence.label}</LockedValue>
            ) : (
              <Picker<DuesCadence>
                size="chip"
                label={WORDS.cadence}
                value={config.cadence}
                options={DUES_CADENCE_OPTIONS}
                disabled={disabled}
                onChange={(next) =>
                  void dues.save({ cadence: next }).then(sayFailure)
                }
              />
            )
          }
        />
        <SavedNumberRow
          title={WORDS.grace}
          value={String(config.grace_days)}
          unit={WORDS.days}
          {...DUES_COUNT_BOUNDS.grace_days}
          required
          disabled={disabled}
          locked={locked}
          onSave={(next) => dues.save({ grace_days: Number(next) })}
        />
        <Row
          title={WORDS.installments}
          trailing={
            <Switch
              label={WORDS.installments}
              checked={config.installments_allowed}
              disabled={disabled}
              locked={locked}
              onCheckedChange={(next) =>
                // The switch is the confirmation; only a failure is said.
                void dues.save({ installments_allowed: next }).then(sayFailure)
              }
            />
          }
        />
        {config.installments_allowed ? (
          <SavedNumberRow
            title={WORDS.installmentCount}
            value={String(config.installment_count)}
            {...DUES_COUNT_BOUNDS.installment_count}
            required
            disabled={disabled}
            locked={locked}
            onSave={(next) => dues.save({ installment_count: Number(next) })}
          />
        ) : null}
      </Group>
      <View style={styles.body}>
        {duesAmountFields(dues.pledgeTerm).map((field) =>
          locked ? (
            <SavedField
              key={field.key}
              label={field.label}
              value={dollarsFact(config[field.key])}
              locked={locked}
              onSave={() => Promise.resolve(true)}
            />
          ) : (
            <SavedField
              key={field.key}
              label={field.label}
              value={dollarsDraft(config[field.key])}
              keyboardType="decimal-pad"
              required
              disabled={disabled}
              accept={acceptsDollars}
              check={(next) =>
                parseDollars(next, duesAmountMaxCents(field.key)) === null ? WORDS.needsAmount : null
              }
              onSave={(next) => dues.saveAmount(field.key, next)}
            />
          ),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[2] },
  body: { gap: space[3] },
});
