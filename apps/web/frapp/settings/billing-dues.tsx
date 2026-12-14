"use client";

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
import { useNetwork } from "@/lib/providers/network-provider";
import { LockedValue } from "../ui/locked";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { SavedField, SavedNumberRow } from "./saved-field";
import { settingMark } from "@repo/hooks/settings-search";

/**
 * Plan and billing › Dues in the new Frapp (#7900): today's Settings › Dues
 * (`apps/web/components/settings/settings-dues-tab.tsx`) with its fields,
 * words and order, each saving on its own. Drawn for a viewer the config
 * read serves (`chapter-config:view`); without `chapter-config:manage`, or
 * while dues is off for the beta, every value is a fact with a lock whose
 * word says why. The rules are `@repo/hooks/dues-settings`, shared with the
 * phone's `apps/mobile/frapp/settings/billing-dues.tsx`.
 */
export function BillingDues() {
  const { isOffline } = useNetwork();
  const dues = useDuesSettings();
  if (!dues.access.reads) return null;
  return (
    <section
      id="settings-dues"
      {...settingMark("dues-amounts")}
      className="fr:flex fr:flex-col fr:gap-2"
    >
      <SectionHeader title={WORDS.title} />
      <DuesBody dues={dues} isOffline={isOffline} />
    </section>
  );
}

type Dues = ReturnType<typeof useDuesSettings>;

function DuesBody({ dues, isOffline }: { dues: Dues; isOffline: boolean }) {
  if (dues.query.isError && !dues.query.data) {
    return (
      <ErrorCard
        title={WORDS.loadFailed}
        onRetry={() => void dues.query.refetch()}
        retrying={dues.query.isFetching}
      />
    );
  }
  if (!dues.query.data) {
    return (
      <Skeleton label={WORDS.loading}>
        <Group>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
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
    <div className="fr:flex fr:flex-col fr:gap-4">
      <Group>
        <Row
          title={WORDS.cadence}
          trailing={
            locked ? (
              <LockedValue why={locked}>{cadence.label}</LockedValue>
            ) : (
              <Picker<DuesCadence>
                size="chip"
                align="end"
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
      <div className="fr:flex fr:flex-col fr:gap-3">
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
      </div>
    </div>
  );
}
