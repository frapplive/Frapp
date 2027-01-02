"use client";

import { exportFileName, rowsToCsv } from "@repo/formatting";
import { useState } from "react";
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
import { serviceSymbol } from "@repo/hooks/profile-records";
import { usePermissionList } from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
import type { PointCategory } from "@repo/validation";
import { downloadBlob } from "../download";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "@repo/ui/web/button";
import {
  Dialog,
  DialogCancel,
  useDialogBusy,
  useDialogChanged,
} from "@repo/ui/web/dialog";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Field, TextArea, TextField } from "@repo/ui/web/field";
import { Picker } from "@repo/ui/web/picker";
import { MoreMenu } from "@repo/ui/web/menu";
import { Group } from "@repo/ui/web/group";
import { Row, RowArrow, RowValue } from "@repo/ui/web/row";
import { ReasonDialog } from "../tasks/task-dialogs";
import { Choice } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { SkeletonRow } from "@repo/ui/web/skeleton";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { tellAs } from "@repo/ui/web/toast";
import { Footnote } from "./footnote";
import { ProofViewer, type Proof } from "../profile/proof-viewer";

/**
 * Two tools of Settings › Chapter › Points and hours (3F9, #7451): the
 * chapter's points ledger with Adjust points, and its service hours, to
 * review and reviewed. Each is a row the page puts under Tools and a view
 * it opens inside the window (`?view=ledger`, `?view=service-history`); the
 * hours to review are also a page of their own (`service-review-page.tsx`).
 * Study hours, the third, is `study-hours.tsx`.
 *
 * The phone's screens are `apps/mobile/frapp/settings/points-tools.tsx`;
 * the model, words and checks are `@repo/hooks/points-tools`.
 */

const tell = tellAs("points-tools: line");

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
  const { canView } = ledgerAccess(usePermissionList());
  if (!canView) return null;
  return (
    <Row
      setting="points-ledger"
      title={ledgerTitle(words)}
      meta={POINTS_LEDGER_WORDS.rowMeta(words)}
      onOpen={onOpen}
      trailing={<RowArrow />}
    />
  );
}

export function PointsLedgerView() {
  const ledger = usePointsLedger();
  const { hold, chatOnly } = usePaidWriteHold();
  const [adjusting, setAdjusting] = useState(false);
  const { words, query } = ledger;

  if (!ledger.canView)
    return <Footnote>{POINTS_LEDGER_WORDS.cantView(words)}</Footnote>;

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      {ledger.policyLine ? <Footnote>{ledger.policyLine}</Footnote> : null}
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
        <Picker<PointCategory | "ALL">
          size="base"
          label={POINTS_LEDGER_WORDS.category}
          value={ledger.filters.category}
          options={ledger.categoryOptions}
          onChange={(category) => ledger.set({ category })}
        />
        <Picker<string>
          size="base"
          label={POINTS_LEDGER_WORDS.member}
          value={ledger.filters.member}
          options={ledger.memberOptions}
          onChange={(member) => ledger.set({ member })}
        />
        <Picker<LedgerShow>
          size="base"
          label={POINTS_LEDGER_WORDS.show}
          value={ledger.filters.show}
          options={LEDGER_SHOW_OPTIONS}
          onChange={(show) => ledger.set({ show })}
        />
        <span className="fr:flex-1" />
        <Button
          label={POINTS_LEDGER_WORDS.exportCsv}
          symbol="download"
          unmet={
            ledger.lines.length === 0
              ? POINTS_LEDGER_WORDS.nothingToExport
              : null
          }
          onClick={() =>
            downloadBlob(
              new Blob([rowsToCsv(ledger.exportRows())], {
                type: "text/csv;charset=utf-8",
              }),
              exportFileName(POINTS_LEDGER_WORDS.exportFile, "csv"),
            )
          }
        />
        {ledger.canAdjust && !chatOnly ? (
          <Button
            label={POINTS_LEDGER_WORDS.adjust(words)}
            symbol="plus"
            {...settingMark("adjust-points")}
            track="Adjust points"
            unmet={hold}
            onClick={() => setAdjusting(true)}
          />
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
      ) : ledger.lines.length > 0 ? (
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
                label={POINTS_LEDGER_WORDS.clearFilters}
                size="small"
                onClick={ledger.clear}
              />
            ) : undefined
          }
        />
      )}
      {ledger.canGoNewer || ledger.canGoOlder ? (
        <div className="fr:flex fr:items-center fr:justify-between fr:gap-2">
          <Button
            label={POINTS_LEDGER_WORDS.newer}
            size="small"
            unmet={ledger.canGoNewer ? null : POINTS_LEDGER_WORDS.newer}
            pending={query.isFetching}
            onClick={ledger.newer}
          />
          <Button
            label={POINTS_LEDGER_WORDS.older}
            size="small"
            unmet={ledger.canGoOlder ? null : POINTS_LEDGER_WORDS.noneOlder}
            pending={query.isFetching}
            onClick={ledger.older}
          />
        </div>
      ) : null}
      <Dialog
        track="points-tools: adjust"
        open={adjusting}
        onOpenChange={setAdjusting}
        title={POINTS_LEDGER_WORDS.adjust(words)}
      >
        {adjusting ? <AdjustForm onClose={() => setAdjusting(false)} /> : null}
      </Dialog>
    </div>
  );
}

/**
 * Adjust points: the ledger's, and a member's own page's, opened on them
 * (3D7, #7439).
 */
export function AdjustForm({
  onClose,
  member,
}: {
  onClose: () => void;
  member?: string;
}) {
  const form = useAdjustPointsForm({ tell, member });
  const { hold } = usePaidWriteHold();
  const unmet = hold ?? form.unmet;
  useDialogChanged(form.changed);
  useDialogBusy(form.saving);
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
      {/* From a member's page the title names them: no one to pick. */}
      {member ? null : (
        <Field label={ADJUST_WORDS.member}>
          <Picker<string>
            value={form.draft.member || null}
            placeholder={ADJUST_WORDS.pickMember}
            options={form.members}
            onChange={(next) => form.set({ member: next })}
          />
        </Field>
      )}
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
        <DialogCancel label={ADJUST_WORDS.cancel} />
        <Button
          label={ADJUST_WORDS.submit}
          type="submit"
          variant="main"
          unmet={unmet ?? null}
          pending={form.saving}
        />
      </div>
    </form>
  );
}

// ── Service history ─────────────────────────────────────────────────────

/** The service history's row under Service hours' Tools, for an approver. */
export function ServiceHistoryRow({ onOpen }: { onOpen: () => void }) {
  if (!canViewServiceHistory(usePermissionList())) {
    return null;
  }
  return (
    <Row
      setting="service-history"
      title={SERVICE_HISTORY_WORDS.title}
      onOpen={onOpen}
      trailing={<RowArrow />}
    />
  );
}

export function ServiceHistoryView() {
  const [proof, setProof] = useState<Proof | null>(null);
  const history = useServiceHistory({ openProof: setProof, tell });
  const { query, words } = history;

  if (!history.canView)
    return <Footnote>{SERVICE_HISTORY_WORDS.cantView}</Footnote>;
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
        <Group>
          <EmptyPlace place="records" />
        </Group>
      ) : history.shown.length === 0 ? (
        <EmptyLine
          line={SERVICE_HISTORY_WORDS.noneMatch}
          action={
            <Button
              label={SERVICE_HISTORY_WORDS.clearFilters}
              size="small"
              onClick={history.clear}
            />
          }
        />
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
                        label={SERVICE_HISTORY_WORDS.viewProof}
                        symbol="attachment"
                        size="small"
                        pending={history.opening}
                        onClick={() => void history.viewProof(entry.id)}
                      />
                    ) : null}
                    <StatusSymbol status={symbol.status} word={symbol.word} />
                  </>
                }
              />
            );
          })}
        </Group>
      )}
      <ProofViewer
        proof={proof}
        title={whoseProof(history.reviewed, proof, history.nameOf)}
        onClose={() => setProof(null)}
      />
    </div>
  );
}

/** Whose entry the proof shown is of. */
function whoseProof(
  entries: readonly { id: string; userId: string }[],
  proof: Proof | null,
  nameOf: (userId: string) => string,
): string {
  const entry = entries.find(({ id }) => id === proof?.entryId);
  return entry ? nameOf(entry.userId) : "";
}

// ── Waiting for review ──────────────────────────────────────────────────

/**
 * Waiting for review's row under Service hours' Tools, for an approver
 * (`service:approve`), with how many wait (#7897 row 12).
 */
export function ServiceReviewRow({ onOpen }: { onOpen: () => void }) {
  const queue = useServiceReviewQueue({ openProof: () => undefined, tell });
  if (!queue.canReview) return null;
  return (
    <Row
      setting="service-review"
      title={SERVICE_REVIEW_WORDS.title}
      onOpen={onOpen}
      value={
        queue.pending.length > 0
          ? SERVICE_REVIEW_WORDS.count(queue.pending.length)
          : null
      }
    />
  );
}

/**
 * The approver's queue (#7897 row 12, folds #7730): each pending entry with
 * who logged it, what, the day and how long. Approve is the row's one
 * button; its ⋯ holds View proof and, last, Reject, which asks first with
 * an optional comment for the member (today's review). The phone's
 * `ServiceReviewScreen` is this view.
 */
export function ServiceReviewView() {
  const [proof, setProof] = useState<Proof | null>(null);
  const queue = useServiceReviewQueue({ openProof: setProof, tell });
  const [rejecting, setRejecting] = useState<PendingEntry | null>(null);
  const [approving, setApproving] = useState<string | null>(null);
  const { query } = queue;

  if (!queue.canReview)
    return <Footnote>{SERVICE_HISTORY_WORDS.cantView}</Footnote>;
  if (query.isError && query.data === undefined) {
    return (
      <ErrorCard
        title={SERVICE_REVIEW_WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  // The viewer's own entry can't be left out until they are known.
  if (!queue.ready) return <Loading />;

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      {queue.pending.length === 0 ? (
        <Group>
          <EmptyPlace place="reviews" />
        </Group>
      ) : (
        <Group aria-label={SERVICE_REVIEW_WORDS.title}>
          {queue.pending.map((entry) => {
            const name = queue.nameOf(entry.userId);
            const symbol = serviceSymbol(entry.status);
            const entries = [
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
                title={name}
                meta={pendingEntryMeta(entry)}
                // What was done is read whole before it is approved, and
                // nowhere else.
                wrap="whole"
                trailingFolds
                menu={entries}
                menuLabel={SERVICE_REVIEW_WORDS.more(name)}
                trailing={
                  <>
                    <StatusSymbol status={symbol.status} word={symbol.word} />
                    {queue.canDecide ? (
                      <Button
                        label={SERVICE_REVIEW_WORDS.approve}
                        size="small"
                        pending={approving === entry.id}
                        onClick={async () => {
                          setApproving(entry.id);
                          await queue.approve(entry);
                          setApproving(null);
                        }}
                      />
                    ) : null}
                    {entries.length > 0 ? (
                      <MoreMenu
                        size="small"
                        label={SERVICE_REVIEW_WORDS.more(name)}
                        entries={entries}
                      />
                    ) : null}
                  </>
                }
              />
            );
          })}
        </Group>
      )}
      {rejecting ? (
        <ReasonDialog
          formId="service-review-reject"
          open
          onOpenChange={(open) => (open ? null : setRejecting(null))}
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
      <ProofViewer
        proof={proof}
        title={whoseProof(queue.pending, proof, queue.nameOf)}
        onClose={() => setProof(null)}
      />
    </div>
  );
}
