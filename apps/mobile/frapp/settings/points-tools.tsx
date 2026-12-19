import { useState, type ReactNode } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import {
  ADJUST_WORDS,
  LEDGER_SHOW_OPTIONS,
  POINTS_LEDGER_WORDS,
  SERVICE_HISTORY_WORDS,
  SERVICE_OUTCOME_OPTIONS,
  SERVICE_REVIEW_WORDS,
  pendingEntryMeta,
  useServiceReviewQueue,
  type PendingEntry,
  STUDY_ZONES_WORDS,
  STUDY_ZONE_RULES,
  ZONE_NAME_MAX,
  canSeeStudyZones,
  canViewServiceHistory,
  ledgerAccess,
  ledgerTitle,
  reviewedEntryMeta,
  studyZoneLine,
  studyZoneUnit,
  studyZones,
  useAdjustPointsForm,
  usePointsLedger,
  useServiceHistory,
  useStudyZoneForm,
  useStudyZones,
  type AdjustCategory,
  type LedgerShow,
  type ReviewedOutcome,
  type StudyZoneModel,
} from "@repo/hooks/points-tools";
import { usePointWords } from "@repo/hooks/use-point-words";
import { featurePage } from "@repo/hooks/settings-feature-page";
import { serviceSymbol } from "@repo/hooks/profile-records";
import {
  useGeofences,
  usePermissionList,
  type SettingsPageView,
} from "@repo/hooks";
import { settingTestId } from "@repo/hooks/settings-search";
import {
  CONTROL_WORDS,
  LOCKED_WORDS,
  type PointCategory,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space, text } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextArea, TextField } from "../ui/field";
import { NumberField } from "../ui/number-field";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { LockedValue, ViewOnly } from "../ui/locked";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { Choice } from "../ui/segments";
import { Sheet } from "../ui/sheet";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import { ReasonSheet } from "../tasks/task-sheets";
import type { MenuEntry } from "../ui/menu";
import { Footnote } from "./feature-page-screen";

/**
 * The three tools of Settings › Chapter › Points and hours on the phone
 * (3F9, #7451), each its own screen pushed from its row: the points ledger
 * with Adjust points, the chapter's reviewed service hours, and its study
 * zones. New on the phone. The same words, filters and order as web's
 * `apps/web/frapp/settings/points-tools.tsx`; the model is
 * `@repo/hooks/points-tools`.
 *
 * The phone has no map, so a zone's outline is drawn on the web, which the
 * Study zones screen says.
 */

const PAGE = featurePage("points-and-hours");

function tell(line: string) {
  toast({ line, track: "points-tools: line" });
}

function useOpenView() {
  const open = useShellNav();
  return (view: SettingsPageView) => open(settingsPageRoute(PAGE, { view }));
}

const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

function ToolScreen({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <Screen header={<Header lead="back" backTo={PAGE.title} title={title} />}>
      {children}
    </Screen>
  );
}

function Loading({ label }: { label: string }) {
  return (
    <Skeleton label={label}>
      <Group>
        <SkeletonRow lead="none" size="base" />
        <SkeletonRow lead="none" size="base" />
        <SkeletonRow lead="none" size="base" />
      </Group>
    </Skeleton>
  );
}

// ── Points ledger ───────────────────────────────────────────────────────

/** The ledger's row under Points' Tools, for a `points:view_all` holder. */
export function PointsLedgerRow() {
  const openView = useOpenView();
  const words = usePointWords();
  const { canView } = ledgerAccess(usePermissionList());
  if (!canView) return null;
  return (
    <Row
      size="base"
      setting="points-ledger"
      title={ledgerTitle(words)}
      meta={POINTS_LEDGER_WORDS.rowMeta(words)}
      trailing={opens}
      onOpen={() => openView("ledger")}
    />
  );
}

export function PointsLedgerScreen() {
  const ledger = usePointsLedger();
  const { hold } = usePaidWriteHold();
  const [adjusting, setAdjusting] = useState(false);
  const { words, query } = ledger;

  let body: ReactNode;
  if (!ledger.canView) {
    body = <Footnote>{POINTS_LEDGER_WORDS.cantView(words)}</Footnote>;
  } else {
    body = (
      <View style={styles.stack}>
        {ledger.policyLine ? <Footnote>{ledger.policyLine}</Footnote> : null}
        <View style={styles.filters}>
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
        </View>
        {ledger.canAdjust ? (
          <View testID={settingTestId("adjust-points")}>
            <Button
              track="points-tools: adjust"
              variant="quiet"
              size="base"
              symbol="plus"
              label={POINTS_LEDGER_WORDS.adjust(words)}
              unmet={hold}
              onPress={() => setAdjusting(true)}
            />
          </View>
        ) : null}
        {query.isError ? (
          <ErrorCard
            title={POINTS_LEDGER_WORDS.failed}
            error={query.error}
            onRetry={() => void query.refetch()}
            retrying={query.isFetching}
          />
        ) : query.isPending ? (
          <Loading label={POINTS_LEDGER_WORDS.loading} />
        ) : ledger.lines.length === 0 ? (
          <EmptyLine
            line={ledger.empty.line}
            action={
              ledger.empty.clears ? (
                <Button
                  variant="quiet"
                  size="base"
                  label={POINTS_LEDGER_WORDS.clearFilters}
                  onPress={ledger.clear}
                />
              ) : undefined
            }
          />
        ) : (
          <Group>
            {ledger.lines.map((line) => (
              <Row
                key={line.id}
                title={line.name}
                meta={line.meta || undefined}
                label={line.spoken}
                trailing={
                  <View style={styles.trailing}>
                    {line.flagged ? (
                      <Text style={styles.flagged}>
                        {POINTS_LEDGER_WORDS.flagged}
                      </Text>
                    ) : null}
                    <Text style={styles.amount}>{line.amount}</Text>
                  </View>
                }
              />
            ))}
          </Group>
        )}
        {ledger.canGoNewer || ledger.canGoOlder ? (
          <View style={styles.paging}>
            <Button
              variant="quiet"
              size="base"
              label={POINTS_LEDGER_WORDS.newer}
              unmet={ledger.canGoNewer ? null : POINTS_LEDGER_WORDS.newer}
              pending={query.isFetching}
              onPress={ledger.newer}
            />
            <Button
              variant="quiet"
              size="base"
              label={POINTS_LEDGER_WORDS.older}
              unmet={ledger.canGoOlder ? null : POINTS_LEDGER_WORDS.noneOlder}
              pending={query.isFetching}
              onPress={ledger.older}
            />
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <ToolScreen title={ledgerTitle(words)}>
      {body}
      {adjusting ? (
        <AdjustSheet
          title={POINTS_LEDGER_WORDS.adjust(words)}
          onClose={() => setAdjusting(false)}
        />
      ) : null}
    </ToolScreen>
  );
}

const CATEGORIES = [
  { value: "MANUAL", label: ADJUST_WORDS.adjustment },
  { value: "FINE", label: ADJUST_WORDS.fine },
] as const;

/**
 * Adjust points in its sheet: the ledger's, and a member's own page's,
 * opened on them (3D7, #7439). Mounted only while open, so each opening
 * starts clean. What was typed is never lost to a tap outside or a drag
 * down: the sheet asks first.
 */
export function AdjustSheet({
  title,
  onClose,
  member,
}: {
  title: string;
  onClose: () => void;
  member?: string;
}) {
  const form = useAdjustPointsForm({ tell, member });
  const { hold } = usePaidWriteHold();
  const unmet = hold ?? form.unmet;
  return (
    <Sheet
      track="points-tools: title"
      open
      onClose={onClose}
      title={title}
      changed={form.changed}
      commit={{
        label: ADJUST_WORDS.submit,
        unmet,
        pending: form.saving,
        onPress: () =>
          void form.save().then((done) => {
            if (done) onClose();
          }),
      }}
    >
      <View style={styles.form}>
        {/* From a member's page the title names them: no one to pick. */}
        {member ? null : (
          <Picker<string>
            label={ADJUST_WORDS.member}
            value={form.draft.member || null}
            placeholder={ADJUST_WORDS.pickMember}
            options={form.members}
            onChange={(next) => form.set({ member: next })}
          />
        )}
        <Field label={ADJUST_WORDS.amount}>
          <TextField
            size="base"
            keyboardType="numbers-and-punctuation"
            value={form.draft.amount}
            onChangeText={(amount) => form.set({ amount })}
          />
        </Field>
        <Choice<AdjustCategory>
          label={ADJUST_WORDS.category}
          value={form.draft.category}
          onChange={(category) => form.set({ category })}
          options={CATEGORIES}
        />
        <Field label={ADJUST_WORDS.reason}>
          <TextArea
            value={form.draft.reason}
            maxLength={ADJUST_WORDS.reasonMax}
            placeholder={ADJUST_WORDS.reasonPlaceholder}
            onChangeText={(reason) => form.set({ reason })}
          />
        </Field>
      </View>
    </Sheet>
  );
}

// ── Service history ─────────────────────────────────────────────────────

function openOutside(url: string) {
  return Linking.openURL(url);
}

/** The service history's row under Service hours' Tools, for an approver. */
export function ServiceHistoryRow() {
  const openView = useOpenView();
  if (!canViewServiceHistory(usePermissionList())) {
    return null;
  }
  return (
    <Row
      size="base"
      setting="service-history"
      title={SERVICE_HISTORY_WORDS.title}
      trailing={opens}
      onOpen={() => openView("service-history")}
    />
  );
}

export function ServiceHistoryScreen() {
  const history = useServiceHistory({ openUrl: openOutside, tell });
  const { query, words } = history;

  let body: ReactNode;
  if (!history.canView) {
    body = <Footnote>{SERVICE_HISTORY_WORDS.cantView}</Footnote>;
  } else if (query.isError && query.data === undefined) {
    body = (
      <ErrorCard
        title={SERVICE_HISTORY_WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  } else if (query.isPending) {
    body = <Loading label={SERVICE_HISTORY_WORDS.loading} />;
  } else {
    body = (
      <View style={styles.stack}>
        <Footnote>{SERVICE_HISTORY_WORDS.line}</Footnote>
        {history.reviewed.length > 0 ? (
          <View style={styles.filters}>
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
            <Text style={styles.count}>
              {SERVICE_HISTORY_WORDS.count(history.shown.length)}
            </Text>
          </View>
        ) : null}
        {history.reviewed.length === 0 ? (
          <EmptyLine line={SERVICE_HISTORY_WORDS.none} />
        ) : history.shown.length === 0 ? (
          <EmptyLine
            line={SERVICE_HISTORY_WORDS.noneMatch}
            action={
              <Button
                variant="quiet"
                size="base"
                label={SERVICE_HISTORY_WORDS.clearFilters}
                onPress={history.clear}
              />
            }
          />
        ) : (
          <Group>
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
                    <StatusSymbol status={symbol.status} word={symbol.word} />
                  }
                  // A tap opens the proof; no long-press menu repeats it
                  // (#7900: no one-item menu).
                  onOpen={
                    entry.proofPath
                      ? () => void history.viewProof(entry.id)
                      : undefined
                  }
                />
              );
            })}
          </Group>
        )}
      </View>
    );
  }
  return <ToolScreen title={SERVICE_HISTORY_WORDS.title}>{body}</ToolScreen>;
}

// ── Waiting for review ──────────────────────────────────────────────────

/**
 * Waiting for review's row under Service hours' Tools, for an approver
 * (`service:approve`), with how many wait (#7897 row 12), web's
 * `ServiceReviewRow`.
 */
export function ServiceReviewRow() {
  const openView = useOpenView();
  const queue = useServiceReviewQueue({ openUrl: openOutside, tell });
  if (!queue.canReview) return null;
  return (
    <Row
      size="base"
      setting="service-review"
      title={SERVICE_REVIEW_WORDS.title}
      trailing={
        <View style={styles.trailing}>
          {queue.pending.length > 0 ? (
            <Text style={styles.count}>
              {SERVICE_REVIEW_WORDS.count(queue.pending.length)}
            </Text>
          ) : null}
          {opens}
        </View>
      }
      onOpen={() => openView("service-review")}
    />
  );
}

/**
 * The approver's queue on the phone (#7897 row 12, folds #7730), web's
 * `ServiceReviewView`: each pending entry with who logged it, what, the day
 * and how long. Approve is the row's one button; its ⋯ (and a long press)
 * holds View proof and, last, Reject, which asks first with an optional
 * comment for the member.
 */
export function ServiceReviewScreen() {
  const queue = useServiceReviewQueue({ openUrl: openOutside, tell });
  const [rejecting, setRejecting] = useState<PendingEntry | null>(null);
  const [approving, setApproving] = useState<string | null>(null);
  const { query } = queue;

  let body: ReactNode;
  if (!queue.canReview) {
    body = <Footnote>{SERVICE_HISTORY_WORDS.cantView}</Footnote>;
  } else if (query.isError && query.data === undefined) {
    body = (
      <ErrorCard
        title={SERVICE_REVIEW_WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  } else if (!queue.ready) {
    // The viewer's own entry can't be left out until they are known.
    body = <Loading label={SERVICE_HISTORY_WORDS.loading} />;
  } else {
    body = (
      <View style={styles.stack}>
        <Footnote>{SERVICE_REVIEW_WORDS.line}</Footnote>
        {queue.pending.length === 0 ? (
          <EmptyLine line={SERVICE_REVIEW_WORDS.none} />
        ) : (
          <Group>
            {queue.pending.map((entry) => {
              const symbol = serviceSymbol(entry.status);
              const menu: MenuEntry[] = [
                ...(entry.proofPath
                  ? [
                      {
                        label: SERVICE_HISTORY_WORDS.viewProof,
                        icon: "attachment" as const,
                        onSelect: () => void queue.viewProof(entry.id),
                      },
                      "separator" as const,
                    ]
                  : []),
                {
                  label: SERVICE_REVIEW_WORDS.reject,
                  icon: "close",
                  danger: true,
                  onSelect: () => setRejecting(entry),
                },
              ];
              return (
                <Row
                  key={entry.id}
                  title={queue.nameOf(entry.userId)}
                  meta={pendingEntryMeta(entry)}
                  menu={menu}
                  more
                  trailing={
                    <View style={styles.trailing}>
                      <StatusSymbol status={symbol.status} word={symbol.word} />
                      <Button
                        size="base"
                        label={SERVICE_REVIEW_WORDS.approve}
                        pending={approving === entry.id}
                        onPress={async () => {
                          setApproving(entry.id);
                          await queue.approve(entry);
                          setApproving(null);
                        }}
                      />
                    </View>
                  }
                />
              );
            })}
          </Group>
        )}
        {rejecting ? (
          <ReasonSheet
            open
            onClose={() => setRejecting(null)}
            title={SERVICE_REVIEW_WORDS.rejectTitle(rejecting.description)}
            line={SERVICE_REVIEW_WORDS.rejectLine}
            label={SERVICE_REVIEW_WORDS.commentLabel}
            placeholder={SERVICE_REVIEW_WORDS.commentPlaceholder}
            commit={SERVICE_REVIEW_WORDS.rejectCommit}
            maxLength={SERVICE_REVIEW_WORDS.commentMax}
            pending={queue.busy}
            onSend={(comment) => queue.reject(rejecting, comment)}
            failed={SERVICE_REVIEW_WORDS.rejectFailed}
          />
        ) : null}
      </View>
    );
  }
  return <ToolScreen title={SERVICE_REVIEW_WORDS.title}>{body}</ToolScreen>;
}

// ── Study zones ─────────────────────────────────────────────────────────

/**
 * The zones' row under Study hours' Tools: a `geofences:manage` holder's to
 * change, a `members:view` holder's to read as facts (#2571).
 */
export function StudyZonesRow() {
  const openView = useOpenView();
  const sees = canSeeStudyZones(usePermissionList());
  const query = useGeofences({ enabled: sees });
  if (!sees) return null;
  return (
    <Row
      size="base"
      setting="study-zones"
      title={STUDY_ZONES_WORDS.title}
      meta={
        query.data !== undefined
          ? STUDY_ZONES_WORDS.count(studyZones(query.data).length)
          : undefined
      }
      trailing={opens}
      onOpen={() => openView("study-zones")}
    />
  );
}

export function StudyZonesScreen() {
  const zones = useStudyZones({ tell });
  const { hold } = usePaidWriteHold();
  const [editing, setEditing] = useState<StudyZoneModel | null>(null);
  const { query, words } = zones;

  // A role that can't change the zones reads them as facts (#2571); one
  // that can't even list them gets the lock alone.
  const readOnly = zones.canManage ? null : (
    <View style={styles.viewOnly}>
      <ViewOnly why={STUDY_ZONES_WORDS.cantChange} />
    </View>
  );
  let body: ReactNode;
  if (!zones.canSee) {
    body = readOnly;
  } else if (query.isError) {
    body = (
      <ErrorCard
        title={STUDY_ZONES_WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  } else if (query.isPending) {
    body = <Loading label={STUDY_ZONES_WORDS.loading} />;
  } else {
    body = (
      <View style={styles.stack}>
        {readOnly}
        {zones.zones.length === 0 ? (
          <EmptyLine line={STUDY_ZONES_WORDS.none} />
        ) : (
          <Group>
            {zones.zones.map((zone) => (
              <Row
                key={zone.id}
                title={zone.name}
                meta={studyZoneLine(zone, words)}
                onOpen={zones.canManage ? () => setEditing(zone) : undefined}
                trailing={
                  zones.canManage ? (
                    <Switch
                      track="points-tools: zone name"
                      label={`${zone.name}: ${STUDY_ZONES_WORDS.on}`}
                      checked={zone.active}
                      disabled={Boolean(hold)}
                      onCheckedChange={(next) =>
                        void zones.setActive(zone, next)
                      }
                    />
                  ) : (
                    <LockedValue why={STUDY_ZONES_WORDS.cantChange}>
                      {zone.active ? LOCKED_WORDS.on : LOCKED_WORDS.off}
                    </LockedValue>
                  )
                }
              />
            ))}
          </Group>
        )}
        {zones.canManage ? (
          <Footnote>{STUDY_ZONES_WORDS.onWeb}</Footnote>
        ) : null}
      </View>
    );
  }

  return (
    <ToolScreen title={STUDY_ZONES_WORDS.title}>
      {body}
      {editing ? (
        <ZoneForm
          key={editing.id}
          zone={editing}
          onClose={() => setEditing(null)}
          onDelete={zones.remove}
          deleting={zones.deleting}
        />
      ) : null}
    </ToolScreen>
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
  // The form owns its sheet, so a close asks before throwing typing away.
  return (
    <Sheet
      open
      onClose={onClose}
      title={STUDY_ZONES_WORDS.edit}
      changed={form.changed}
      commit={{
        label: STUDY_ZONES_WORDS.save,
        unmet: hold ?? form.unmet,
        pending: form.saving,
        onPress: () =>
          void form.save().then((done) => {
            if (done) onClose();
          }),
      }}
      options={
        <Button
          variant="quietDanger"
          size="base"
          label={STUDY_ZONES_WORDS.delete}
          onPress={() => setConfirming(true)}
        />
      }
    >
      <View style={styles.form}>
        <Field label={STUDY_ZONES_WORDS.name}>
          <TextField
            size="base"
            value={form.draft.name}
            maxLength={ZONE_NAME_MAX}
            onChangeText={form.setName}
          />
        </Field>
        <Group>
          {STUDY_ZONE_RULES.map((rule) => (
            <Row
              key={rule.key}
              size="base"
              title={rule.label}
              trailing={
                <NumberField
                  label={rule.label}
                  value={form.draft.rules[rule.key]}
                  onChange={(value) => form.setRule(rule.key, value)}
                  unit={studyZoneUnit(
                    rule.unit,
                    form.draft.rules[rule.key],
                    form.words,
                  )}
                />
              }
            />
          ))}
        </Group>
        <Footnote>{STUDY_ZONES_WORDS.earnsLine}</Footnote>
        <Dialog
          track="points-tools: delete title"
          open={confirming}
          title={STUDY_ZONES_WORDS.deleteTitle(zone.name)}
          line={STUDY_ZONES_WORDS.deleteLine}
          onClose={() => setConfirming(false)}
          actions={
            <>
              <Button
                variant="quiet"
                size="base"
                label={CONTROL_WORDS.cancel}
                onPress={() => setConfirming(false)}
              />
              <Button
                variant="danger"
                size="base"
                label={STUDY_ZONES_WORDS.deleteConfirm}
                pending={deleting}
                unmet={hold}
                onPress={() =>
                  void onDelete(zone).then((done) => {
                    setConfirming(false);
                    if (done) onClose();
                  })
                }
              />
            </>
          }
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  viewOnly: { flexDirection: "row", justifyContent: "flex-end" },
  filters: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  paging: { flexDirection: "row", justifyContent: "space-between" },
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
  flagged: { ...text("meta", "medium"), color: color.bad },
  amount: { ...text("label", "semibold"), color: color.text },
  count: { ...text("meta"), color: color.textMuted },
  form: { gap: space[4], paddingBottom: space[4] },
});
