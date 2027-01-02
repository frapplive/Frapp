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
  canViewServiceHistory,
  ledgerAccess,
  ledgerTitle,
  reviewedEntryMeta,
  useAdjustPointsForm,
  usePointsLedger,
  useServiceHistory,
  type AdjustCategory,
  type LedgerShow,
  type ReviewedOutcome,
} from "@repo/hooks/points-tools";
import { usePointWords } from "@repo/hooks/use-point-words";
import { featurePage } from "@repo/hooks/settings-feature-page";
import { serviceSymbol } from "@repo/hooks/profile-records";
import { usePermissionList, type SettingsPageView } from "@repo/hooks";
import { settingTestId } from "@repo/hooks/settings-search";
import { STUDY_HOURS_WORDS } from "@repo/hooks/study-hours";
import type { PointCategory } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Field, TextArea, TextField } from "@repo/ui/phone/field";
import { Header } from "../ui/header";
import { Picker } from "@repo/ui/phone/picker";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { Choice } from "@repo/ui/phone/segments";
import { Sheet } from "@repo/ui/phone/sheet";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { StatusSymbol } from "@repo/ui/phone/word-mark";
import { tellAs } from "@repo/ui/phone/toast";
import { ReasonSheet } from "../tasks/task-sheets";
import type { MenuEntry } from "@repo/ui/phone/menu";

/**
 * The tools of Settings › Chapter › Points and hours on the phone (3F9,
 * #7451), each its own screen pushed from its row: the points ledger with
 * Adjust points, and the chapter's service hours to review and reviewed. The
 * same words, filters and order as web's
 * `apps/web/frapp/settings/points-tools.tsx`; the model is
 * `@repo/hooks/points-tools`. Study hours' screen is `study-hours.tsx`.
 */

const PAGE = featurePage("points-and-hours");

const tell = tellAs("points-tools: line");

function useOpenView() {
  const open = useShellNav();
  return (view: SettingsPageView) => open(settingsPageRoute(PAGE, { view }));
}

function ToolScreen({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <Screen bar={{ backTo: PAGE.title }} header={<Header title={title} />}>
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
      trailing={<RowArrow />}
      onOpen={() => openView("ledger")}
    />
  );
}

export function PointsLedgerScreen() {
  const ledger = usePointsLedger();
  const { hold, chatOnly } = usePaidWriteHold();
  const [adjusting, setAdjusting] = useState(false);
  const { words, query } = ledger;

  let body: ReactNode;
  if (!ledger.canView) {
    body = <GroupNote>{POINTS_LEDGER_WORDS.cantView(words)}</GroupNote>;
  } else {
    body = (
      <AtInset style={styles.stack}>
        {ledger.policyLine ? <GroupNote>{ledger.policyLine}</GroupNote> : null}
        <View style={styles.filters}>
          <Picker<PointCategory | "ALL">
            size="small"
            label={POINTS_LEDGER_WORDS.category}
            value={ledger.filters.category}
            options={ledger.categoryOptions}
            onChange={(category) => ledger.set({ category })}
          />
          <Picker<string>
            size="small"
            label={POINTS_LEDGER_WORDS.member}
            value={ledger.filters.member}
            options={ledger.memberOptions}
            onChange={(member) => ledger.set({ member })}
          />
          <Picker<LedgerShow>
            size="small"
            label={POINTS_LEDGER_WORDS.show}
            value={ledger.filters.show}
            options={LEDGER_SHOW_OPTIONS}
            onChange={(show) => ledger.set({ show })}
          />
        </View>
        {ledger.canAdjust && !chatOnly ? (
          <View testID={settingTestId("adjust-points")}>
            <Button
              track="points-tools: adjust"
              variant="quiet"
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
        ) : ledger.lines.length > 0 ? (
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
        ) : ledger.empty.line === null ? (
          <Group>
            <EmptyPlace place="pointsHistory" />
          </Group>
        ) : (
          <EmptyLine
            line={ledger.empty.line}
            action={
              ledger.empty.clears ? (
                <Button
                  variant="quiet"
                  size="small"
                  label={POINTS_LEDGER_WORDS.clearFilters}
                  onPress={ledger.clear}
                />
              ) : undefined
            }
          />
        )}
        {ledger.canGoNewer || ledger.canGoOlder ? (
          <View style={styles.paging}>
            <Button
              variant="quiet"
              label={POINTS_LEDGER_WORDS.newer}
              unmet={ledger.canGoNewer ? null : POINTS_LEDGER_WORDS.newer}
              pending={query.isFetching}
              onPress={ledger.newer}
            />
            <Button
              variant="quiet"
              label={POINTS_LEDGER_WORDS.older}
              unmet={ledger.canGoOlder ? null : POINTS_LEDGER_WORDS.noneOlder}
              pending={query.isFetching}
              onPress={ledger.older}
            />
          </View>
        ) : null}
      </AtInset>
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

/** The service history's row under Hours' Tools, for an approver. */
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
      trailing={<RowArrow />}
      onOpen={() => openView("service-history")}
    />
  );
}

export function ServiceHistoryScreen() {
  const history = useServiceHistory({
    openProof: ({ url }) => openOutside(url),
    tell,
  });
  const { query, words } = history;

  let body: ReactNode;
  if (!history.canView) {
    body = <GroupNote>{SERVICE_HISTORY_WORDS.cantView}</GroupNote>;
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
      <AtInset style={styles.stack}>
        {history.reviewed.length > 0 ? (
          <View style={styles.filters}>
            <Picker<string>
              size="small"
              label={SERVICE_HISTORY_WORDS.member}
              value={history.member}
              options={history.memberOptions}
              onChange={history.setMember}
            />
            <Picker<ReviewedOutcome>
              size="small"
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
          <Group>
            <EmptyPlace place="records" />
          </Group>
        ) : history.shown.length === 0 ? (
          <EmptyLine
            line={SERVICE_HISTORY_WORDS.noneMatch}
            action={
              <Button
                variant="quiet"
                size="small"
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
      </AtInset>
    );
  }
  return <ToolScreen title={SERVICE_HISTORY_WORDS.title}>{body}</ToolScreen>;
}

// ── Waiting for review ──────────────────────────────────────────────────

/**
 * Waiting for review's row under Hours' Tools, for an approver
 * (`service:approve`), with how many wait (#7897 row 12), web's
 * `ServiceReviewRow`.
 */
export function ServiceReviewRow() {
  const openView = useOpenView();
  const queue = useServiceReviewQueue({
    openProof: ({ url }) => openOutside(url),
    tell,
  });
  if (!queue.canReview) return null;
  return (
    <Row
      size="base"
      setting="service-review"
      title={SERVICE_REVIEW_WORDS.title}
      value={
        queue.pending.length > 0
          ? SERVICE_REVIEW_WORDS.count(queue.pending.length)
          : null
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
  const queue = useServiceReviewQueue({
    openProof: ({ url }) => openOutside(url),
    tell,
  });
  const [rejecting, setRejecting] = useState<PendingEntry | null>(null);
  const [approving, setApproving] = useState<string | null>(null);
  const { query } = queue;

  let body: ReactNode;
  if (!queue.canReview) {
    body = <GroupNote>{SERVICE_HISTORY_WORDS.cantView}</GroupNote>;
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
      <AtInset style={styles.stack}>
        {queue.pending.length === 0 ? (
          <Group>
            <EmptyPlace place="reviews" />
          </Group>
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
                      ...(queue.canDecide ? ["separator" as const] : []),
                    ]
                  : []),
                ...(queue.canDecide
                  ? [
                      {
                        label: SERVICE_REVIEW_WORDS.reject,
                        icon: "close" as const,
                        danger: true,
                        onSelect: () => setRejecting(entry),
                      },
                    ]
                  : []),
              ];
              return (
                <Row
                  key={entry.id}
                  title={queue.nameOf(entry.userId)}
                  meta={pendingEntryMeta(entry)}
                  // What was done is read whole before it is approved, and
                  // nowhere else.
                  wrap="whole"
                  menu={menu}
                  more={menu.length > 0}
                  trailing={
                    <View style={styles.trailing}>
                      <StatusSymbol status={symbol.status} word={symbol.word} />
                      {queue.canDecide ? (
                        <Button
                          size="small"
                          label={SERVICE_REVIEW_WORDS.approve}
                          pending={approving === entry.id}
                          onPress={async () => {
                            setApproving(entry.id);
                            await queue.approve(entry);
                            setApproving(null);
                          }}
                        />
                      ) : null}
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
      </AtInset>
    );
  }
  return <ToolScreen title={SERVICE_REVIEW_WORDS.title}>{body}</ToolScreen>;
}

// ── Study hours ─────────────────────────────────────────────────────────

/** Study hours' row under Hours' Tools, for whoever manages them (#8758). */
export function StudyHoursRow() {
  const openView = useOpenView();
  return (
    <Row
      size="base"
      setting="study-hours"
      title={STUDY_HOURS_WORDS.title}
      trailing={<RowArrow />}
      onOpen={() => openView("study-hours")}
    />
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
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
