"use client";

import { ChevronRight, Paperclip, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  ADJUST_WORDS,
  LEDGER_SHOW_OPTIONS,
  POINTS_LEDGER_WORDS,
  SERVICE_HISTORY_WORDS,
  SERVICE_OUTCOME_OPTIONS,
  STUDY_ZONES_WORDS,
  STUDY_ZONE_RULES,
  ZONE_NAME_MAX,
  canManageStudyZones,
  canViewServiceHistory,
  ledgerAccess,
  ledgerTitle,
  reviewedEntryMeta,
  studyZoneLine,
  studyZoneOutlineAddress,
  studyZoneUnit,
  studyZones,
  useAdjustPointsForm,
  usePointWords,
  usePointsLedger,
  useServiceHistory,
  useStudyZoneForm,
  useStudyZones,
  type AdjustCategory,
  type LedgerShow,
  type ReviewedOutcome,
  type StudyZoneModel,
} from "@repo/hooks/points-tools";
import { serviceSymbol } from "@repo/hooks/profile-records";
import { useGeofences, useMyPermissions } from "@repo/hooks";
import { CONTROL_WORDS, type PointCategory } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextArea, TextField } from "../ui/field";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Choice } from "../ui/segments";
import { EmptyLine, ErrorCard, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { RowValue } from "./notifications-page";

/**
 * The three tools of Settings › Chapter › Points and hours (3F9, #7451):
 * the chapter's points ledger with Adjust points, its reviewed service
 * hours, and its study zones. Each is a row the page puts under Tools and a
 * view it opens inside the window (`?view=ledger`, `?view=service-history`,
 * `?view=study-zones`).
 *
 * Rebuilt from today's `points-ledger.tsx`, `service-history.tsx` and
 * `study-zones-manager.tsx`. A zone's outline is drawn on today's map
 * editor, which New zone and Edit outline open: the new tree has no map.
 *
 * The phone's screens are `apps/mobile/frapp/settings/points-tools.tsx`;
 * the model, words and checks are `@repo/hooks/points-tools`.
 */

function tell(line: string) {
  toast({ line });
}

function permissionsOf(data: { permissions?: unknown } | undefined) {
  return Array.isArray(data?.permissions)
    ? (data.permissions as string[])
    : undefined;
}

function Opens() {
  return (
    <ChevronRight
      aria-hidden="true"
      className="fr:size-icon-small fr:text-text-faint"
    />
  );
}

function Line({ children }: { children: ReactNode }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">{children}</p>
  );
}

function Loading() {
  return (
    <Group>
      <SkeletonRow lead="none" />
      <SkeletonRow lead="none" />
      <SkeletonRow lead="none" />
    </Group>
  );
}

// ── Points ledger ───────────────────────────────────────────────────────

/** The ledger's row under Points' Tools, for a `points:view_all` holder. */
export function PointsLedgerRow({ onOpen }: { onOpen: () => void }) {
  const words = usePointWords();
  const { canView } = ledgerAccess(permissionsOf(useMyPermissions().data));
  if (!canView) return null;
  return (
    <Row
      title={ledgerTitle(words)}
      meta={POINTS_LEDGER_WORDS.rowMeta(words)}
      onOpen={onOpen}
      trailing={<Opens />}
    />
  );
}

export function PointsLedgerView() {
  const ledger = usePointsLedger();
  const { hold } = usePaidWriteHold();
  const [adjusting, setAdjusting] = useState(false);
  const { words, query } = ledger;

  if (!ledger.canView)
    return <Line>{POINTS_LEDGER_WORDS.cantView(words)}</Line>;

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      {ledger.policyLine ? <Line>{ledger.policyLine}</Line> : null}
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
        <Picker<PointCategory | "ALL">
          size="chip"
          label={POINTS_LEDGER_WORDS.category}
          value={ledger.filters.category}
          options={ledger.categoryOptions}
          onChange={(category) => ledger.set({ category })}
        />
        <Picker<string>
          size="chip"
          label={POINTS_LEDGER_WORDS.member}
          value={ledger.filters.member}
          options={ledger.memberOptions}
          onChange={(member) => ledger.set({ member })}
        />
        <Picker<LedgerShow>
          size="chip"
          label={POINTS_LEDGER_WORDS.show}
          value={ledger.filters.show}
          options={LEDGER_SHOW_OPTIONS}
          onChange={(show) => ledger.set({ show })}
        />
        <span className="fr:flex-1" />
        {ledger.canAdjust ? (
          <Button unmet={hold} onClick={() => setAdjusting(true)}>
            <Plus aria-hidden="true" className="fr:size-icon-small" />
            {POINTS_LEDGER_WORDS.adjust(words)}
          </Button>
        ) : null}
      </div>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorCard
          title={POINTS_LEDGER_WORDS.failed}
          error={query.error}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : ledger.lines.length === 0 ? (
        <EmptyLine
          action={
            ledger.empty.clears ? (
              <Button size="small" onClick={ledger.clear}>
                {POINTS_LEDGER_WORDS.clearFilters}
              </Button>
            ) : undefined
          }
        >
          {ledger.empty.line}
        </EmptyLine>
      ) : (
        <Group aria-label={ledgerTitle(words)}>
          {ledger.lines.map((line) => (
            <Row
              key={line.id}
              title={line.name}
              meta={line.meta || undefined}
              trailing={
                <>
                  {line.flagged ? (
                    <span className="fr:text-meta fr:font-medium fr:text-bad">
                      {POINTS_LEDGER_WORDS.flagged}
                    </span>
                  ) : null}
                  <span
                    aria-label={line.spoken}
                    className="fr:text-label fr:font-semibold fr:tabular-nums fr:text-text"
                  >
                    {line.amount}
                  </span>
                </>
              }
            />
          ))}
        </Group>
      )}
      {ledger.canGoNewer || ledger.canGoOlder ? (
        <div className="fr:flex fr:items-center fr:justify-between fr:gap-2">
          <Button
            size="small"
            unmet={ledger.canGoNewer ? null : POINTS_LEDGER_WORDS.newer}
            pending={query.isFetching}
            onClick={ledger.newer}
          >
            {POINTS_LEDGER_WORDS.newer}
          </Button>
          <Button
            size="small"
            unmet={ledger.canGoOlder ? null : POINTS_LEDGER_WORDS.noneOlder}
            pending={query.isFetching}
            onClick={ledger.older}
          >
            {POINTS_LEDGER_WORDS.older}
          </Button>
        </div>
      ) : null}
      <Dialog
        open={adjusting}
        onOpenChange={setAdjusting}
        title={POINTS_LEDGER_WORDS.adjust(words)}
      >
        {adjusting ? <AdjustForm onClose={() => setAdjusting(false)} /> : null}
      </Dialog>
    </div>
  );
}

function AdjustForm({ onClose }: { onClose: () => void }) {
  const form = useAdjustPointsForm({ tell });
  const { hold } = usePaidWriteHold();
  const unmet = hold ?? form.unmet;
  const categories = [
    { value: "MANUAL", label: ADJUST_WORDS.adjustment },
    { value: "FINE", label: ADJUST_WORDS.fine },
  ] as const;
  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (unmet || form.saving) return;
        void form.save().then((done) => {
          if (done) onClose();
        });
      }}
    >
      <Field label={ADJUST_WORDS.member}>
        <Picker<string>
          value={form.draft.member || null}
          placeholder={ADJUST_WORDS.pickMember}
          options={form.members}
          onChange={(member) => form.set({ member })}
        />
      </Field>
      <Field label={ADJUST_WORDS.amount}>
        <TextField
          size="base"
          inputMode="numeric"
          value={form.draft.amount}
          onChange={(event) => form.set({ amount: event.target.value })}
        />
      </Field>
      <div className="fr:flex fr:flex-col fr:gap-1.5">
        <span className="fr:text-label fr:text-text-muted">
          {ADJUST_WORDS.category}
        </span>
        <Choice<AdjustCategory>
          label={ADJUST_WORDS.category}
          value={form.draft.category}
          onChange={(category) => form.set({ category })}
          options={categories}
        />
      </div>
      <Field label={ADJUST_WORDS.reason}>
        <TextArea
          value={form.draft.reason}
          maxLength={ADJUST_WORDS.reasonMax}
          placeholder={ADJUST_WORDS.reasonPlaceholder}
          onChange={(event) => form.set({ reason: event.target.value })}
        />
      </Field>
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
        <Button variant="quiet" onClick={onClose}>
          {ADJUST_WORDS.cancel}
        </Button>
        <Button
          type="submit"
          variant="main"
          unmet={unmet ?? null}
          pending={form.saving}
        >
          {ADJUST_WORDS.submit}
        </Button>
      </div>
    </form>
  );
}

// ── Service history ─────────────────────────────────────────────────────

function openInNewTab(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

/** The service history's row under Service hours' Tools, for an approver. */
export function ServiceHistoryRow({ onOpen }: { onOpen: () => void }) {
  if (!canViewServiceHistory(permissionsOf(useMyPermissions().data))) {
    return null;
  }
  return (
    <Row
      title={SERVICE_HISTORY_WORDS.title}
      onOpen={onOpen}
      trailing={<Opens />}
    />
  );
}

export function ServiceHistoryView() {
  const history = useServiceHistory({ openUrl: openInNewTab, tell });
  const { query, words } = history;

  if (!history.canView) return <Line>{SERVICE_HISTORY_WORDS.cantView}</Line>;
  if (query.isPending) return <Loading />;
  if (query.isError && query.data === undefined) {
    return (
      <ErrorCard
        title={SERVICE_HISTORY_WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <Line>{SERVICE_HISTORY_WORDS.line}</Line>
      {history.reviewed.length > 0 ? (
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
          <Picker<string>
            size="chip"
            label={SERVICE_HISTORY_WORDS.member}
            value={history.member}
            options={history.memberOptions}
            onChange={history.setMember}
          />
          <Picker<ReviewedOutcome>
            size="chip"
            label={SERVICE_HISTORY_WORDS.outcome}
            value={history.outcome}
            options={SERVICE_OUTCOME_OPTIONS}
            onChange={history.setOutcome}
          />
          <span className="fr:flex-1" />
          <RowValue>
            {SERVICE_HISTORY_WORDS.count(history.shown.length)}
          </RowValue>
        </div>
      ) : null}
      {history.reviewed.length === 0 ? (
        <EmptyLine>{SERVICE_HISTORY_WORDS.none}</EmptyLine>
      ) : history.shown.length === 0 ? (
        <EmptyLine
          action={
            <Button size="small" onClick={history.clear}>
              {SERVICE_HISTORY_WORDS.clearFilters}
            </Button>
          }
        >
          {SERVICE_HISTORY_WORDS.noneMatch}
        </EmptyLine>
      ) : (
        <Group aria-label={SERVICE_HISTORY_WORDS.title}>
          {history.shown.map((entry) => {
            const symbol = serviceSymbol(entry.status);
            const meta = [
              entry.description || null,
              reviewedEntryMeta(entry, words),
              entry.reviewComment
                ? SERVICE_HISTORY_WORDS.reviewerNote(entry.reviewComment)
                : null,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <Row
                key={entry.id}
                title={history.nameOf(entry.userId)}
                meta={meta}
                trailing={
                  <>
                    {entry.proofPath ? (
                      <Button
                        size="small"
                        pending={history.opening}
                        onClick={() => void history.viewProof(entry.id)}
                      >
                        <Paperclip
                          aria-hidden="true"
                          className="fr:size-icon-small"
                        />
                        {SERVICE_HISTORY_WORDS.viewProof}
                      </Button>
                    ) : null}
                    <StatusSymbol status={symbol.status} word={symbol.word} />
                  </>
                }
              />
            );
          })}
        </Group>
      )}
    </div>
  );
}

// ── Study zones ─────────────────────────────────────────────────────────

/** The zones' row under Study hours' Tools, for a `geofences:manage` holder. */
export function StudyZonesRow({ onOpen }: { onOpen: () => void }) {
  const manages = canManageStudyZones(permissionsOf(useMyPermissions().data));
  const query = useGeofences({ enabled: manages });
  if (!manages) return null;
  return (
    <Row
      title={STUDY_ZONES_WORDS.title}
      onOpen={onOpen}
      trailing={
        <>
          {query.data !== undefined ? (
            <RowValue>
              {STUDY_ZONES_WORDS.count(studyZones(query.data).length)}
            </RowValue>
          ) : null}
          <Opens />
        </>
      }
    />
  );
}

export function StudyZonesView() {
  const zones = useStudyZones({ tell });
  const { hold } = usePaidWriteHold();
  const [editing, setEditing] = useState<StudyZoneModel | null>(null);
  const { query, words } = zones;
  const newAddress = studyZoneOutlineAddress(null);

  if (!zones.canManage) return <Line>{STUDY_ZONES_WORDS.cantChange}</Line>;
  if (query.isPending) return <Loading />;
  if (query.isError) {
    return (
      <ErrorCard
        title={STUDY_ZONES_WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <Line>{STUDY_ZONES_WORDS.outlineLine}</Line>
      {newAddress ? (
        <div>
          {hold ? (
            <Button unmet={hold}>
              <Plus aria-hidden="true" className="fr:size-icon-small" />
              {STUDY_ZONES_WORDS.newZone}
            </Button>
          ) : (
            <Button asChild>
              <a href={newAddress}>
                <Plus aria-hidden="true" className="fr:size-icon-small" />
                {STUDY_ZONES_WORDS.newZone}
              </a>
            </Button>
          )}
        </div>
      ) : null}
      {zones.zones.length === 0 ? (
        <EmptyLine>{STUDY_ZONES_WORDS.none}</EmptyLine>
      ) : (
        <Group aria-label={STUDY_ZONES_WORDS.title}>
          {zones.zones.map((zone) => (
            <Row
              key={zone.id}
              title={zone.name}
              meta={studyZoneLine(zone, words)}
              onOpen={() => setEditing(zone)}
              trailing={
                <Switch
                  label={`${zone.name}: ${STUDY_ZONES_WORDS.on}`}
                  checked={zone.active}
                  disabled={Boolean(hold)}
                  title={hold ?? undefined}
                  onCheckedChange={(next) => void zones.setActive(zone, next)}
                />
              }
            />
          ))}
        </Group>
      )}
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => (open ? undefined : setEditing(null))}
        title={STUDY_ZONES_WORDS.edit}
      >
        {editing ? (
          <ZoneForm
            key={editing.id}
            zone={editing}
            onClose={() => setEditing(null)}
            onDelete={zones.remove}
            deleting={zones.deleting}
          />
        ) : null}
      </Dialog>
    </div>
  );
}

function ZoneForm({
  zone,
  onClose,
  onDelete,
  deleting,
}: {
  zone: StudyZoneModel;
  onClose: () => void;
  onDelete: (zone: StudyZoneModel) => Promise<boolean>;
  deleting: boolean;
}) {
  const form = useStudyZoneForm({ zone, tell });
  const { hold } = usePaidWriteHold();
  const [confirming, setConfirming] = useState(false);
  const unmet = hold ?? form.unmet;
  const outline = studyZoneOutlineAddress(zone.id);

  if (confirming) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-4">
        <p className="fr:m-0 fr:text-body fr:text-text">
          {STUDY_ZONES_WORDS.deleteTitle(zone.name)}
        </p>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {STUDY_ZONES_WORDS.deleteLine}
        </p>
        <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
          <Button variant="quiet" onClick={() => setConfirming(false)}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="danger"
            pending={deleting}
            unmet={hold ?? null}
            onClick={() =>
              void onDelete(zone).then((done) => {
                if (done) onClose();
              })
            }
          >
            {STUDY_ZONES_WORDS.deleteConfirm}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (unmet || form.saving) return;
        void form.save().then((done) => {
          if (done) onClose();
        });
      }}
    >
      <Field label={STUDY_ZONES_WORDS.name}>
        <TextField
          size="base"
          value={form.draft.name}
          maxLength={ZONE_NAME_MAX}
          autoFocus
          onChange={(event) => form.setName(event.target.value)}
        />
      </Field>
      <div className="fr:flex fr:flex-col fr:gap-1.5">
        <span className="fr:text-label fr:text-text-muted">
          {STUDY_ZONES_WORDS.earns}
        </span>
        <Group>
          {STUDY_ZONE_RULES.map((rule) => (
            <Row
              key={rule.key}
              title={rule.label}
              trailing={
                <span className="fr:flex fr:items-center fr:gap-2">
                  <TextField
                    size="base"
                    inputMode="numeric"
                    aria-label={rule.label}
                    className="fr:w-16 fr:text-right fr:tabular-nums"
                    value={form.draft.rules[rule.key]}
                    onChange={(event) =>
                      form.setRule(rule.key, event.target.value)
                    }
                  />
                  <span className="fr:w-14 fr:text-label fr:text-text-muted">
                    {studyZoneUnit(
                      rule.unit,
                      form.draft.rules[rule.key],
                      form.words,
                    )}
                  </span>
                </span>
              }
            />
          ))}
        </Group>
        <Line>{STUDY_ZONES_WORDS.earnsLine}</Line>
      </div>
      <div className="fr:flex fr:items-center fr:gap-2">
        <Button variant="quiet" onClick={() => setConfirming(true)}>
          {STUDY_ZONES_WORDS.delete}
        </Button>
        {outline ? (
          <Button variant="quiet" asChild>
            <a href={outline}>{STUDY_ZONES_WORDS.editOutline}</a>
          </Button>
        ) : null}
        <span className="fr:flex-1" />
        <Button variant="quiet" onClick={onClose}>
          {CONTROL_WORDS.cancel}
        </Button>
        <Button
          type="submit"
          variant="main"
          unmet={unmet ?? null}
          pending={form.saving}
        >
          {STUDY_ZONES_WORDS.save}
        </Button>
      </div>
    </form>
  );
}
