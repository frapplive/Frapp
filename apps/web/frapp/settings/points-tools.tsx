"use client";

import { exportFileName, rowsToCsv } from "@repo/formatting";
import { useState, type ReactNode } from "react";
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
  NEW_STUDY_ZONE,
  STUDY_ZONES_WORDS,
  canSeeStudyZones,
  canViewServiceHistory,
  ledgerAccess,
  ledgerTitle,
  reviewedEntryMeta,
  studyZoneLine,
  studyZoneOutlineAddress,
  studyZones,
  studyZonesAddress,
  useAdjustPointsForm,
  usePointsLedger,
  useServiceHistory,
  useStudyZones,
  type AdjustCategory,
  type LedgerShow,
  type ReviewedOutcome,
} from "@repo/hooks/points-tools";
import { usePointWords } from "@repo/hooks/use-point-words";
import { serviceSymbol } from "@repo/hooks/profile-records";
import {
  useCurrentChapter,
  useGeofences,
  usePermissionList,
} from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
import { LOCKED_WORDS, type PointCategory } from "@repo/validation";
import { goWithinPage } from "@/lib/address/address";
import { downloadBlob } from "../download";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogCancel,
  useDialogBusy,
  useDialogChanged,
} from "../ui/dialog";
import { Field, TextArea, TextField } from "../ui/field";
import { Picker } from "../ui/picker";
import { MoreMenu } from "../ui/menu";
import { LockedValue, ViewOnly } from "../ui/locked";
import { Group, Row } from "../ui/row";
import { ReasonDialog } from "../tasks/task-dialogs";
import { Choice } from "../ui/segments";
import { EmptyLine, ErrorCard, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { RowValue } from "./notifications-page";
import { StudyZoneEditor } from "./zone-editor";

/**
 * The three tools of Settings › Chapter › Points and hours (3F9, #7451):
 * the chapter's points ledger with Adjust points, its reviewed service
 * hours, and its study zones. Each is a row the page puts under Tools and a
 * view it opens inside the window (`?view=ledger`, `?view=service-history`,
 * `?view=study-zones`).
 *
 * Rebuilt from today's `points-ledger.tsx`, `service-history.tsx` and
 * `study-zones-manager.tsx`. A zone opens its map editor in place
 * (`zone-editor.tsx`, #7713); the phone, with no map, edits a zone's name
 * and Earns only.
 *
 * The phone's screens are `apps/mobile/frapp/settings/points-tools.tsx`;
 * the model, words and checks are `@repo/hooks/points-tools`.
 */

function tell(line: string) {
  toast({ line, track: "points-tools: line" });
}

function Opens() {
  return (
    <S.open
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
  const { canView } = ledgerAccess(usePermissionList());
  if (!canView) return null;
  return (
    <Row
      setting="points-ledger"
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
        <Button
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
        >
          <S.download aria-hidden="true" className="fr:size-icon-small" />
          {POINTS_LEDGER_WORDS.exportCsv}
        </Button>
        {ledger.canAdjust ? (
          <Button
            {...settingMark("adjust-points")}
            track="Adjust points"
            unmet={hold}
            onClick={() => setAdjusting(true)}
          >
            <S.plus aria-hidden="true" className="fr:size-icon-small" />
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
        <DialogCancel>{ADJUST_WORDS.cancel}</DialogCancel>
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
  if (!canViewServiceHistory(usePermissionList())) {
    return null;
  }
  return (
    <Row
      setting="service-history"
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
                        <S.attachment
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

// ── Waiting for review ──────────────────────────────────────────────────

/**
 * Waiting for review's row under Service hours' Tools, for an approver
 * (`service:approve`), with how many wait (#7897 row 12).
 */
export function ServiceReviewRow({ onOpen }: { onOpen: () => void }) {
  const queue = useServiceReviewQueue({ openUrl: openInNewTab, tell });
  if (!queue.canReview) return null;
  return (
    <Row
      setting="service-review"
      title={SERVICE_REVIEW_WORDS.title}
      onOpen={onOpen}
      trailing={
        <>
          {queue.pending.length > 0 ? (
            <RowValue>
              {SERVICE_REVIEW_WORDS.count(queue.pending.length)}
            </RowValue>
          ) : null}
          <Opens />
        </>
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
  const queue = useServiceReviewQueue({ openUrl: openInNewTab, tell });
  const [rejecting, setRejecting] = useState<PendingEntry | null>(null);
  const [approving, setApproving] = useState<string | null>(null);
  const { query } = queue;

  if (!queue.canReview) return <Line>{SERVICE_HISTORY_WORDS.cantView}</Line>;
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
      <Line>{SERVICE_REVIEW_WORDS.line}</Line>
      {queue.pending.length === 0 ? (
        <EmptyLine>{SERVICE_REVIEW_WORDS.none}</EmptyLine>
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
                      icon: <S.attachment />,
                      onSelect: () => void queue.viewProof(entry.id),
                    },
                    "separator" as const,
                  ]
                : []),
              {
                label: SERVICE_REVIEW_WORDS.reject,
                icon: <S.close />,
                danger: true,
                onSelect: () => setRejecting(entry),
              },
            ];
            return (
              <Row
                key={entry.id}
                title={name}
                meta={pendingEntryMeta(entry)}
                menu={entries}
                menuLabel={SERVICE_REVIEW_WORDS.more(name)}
                trailing={
                  <>
                    <StatusSymbol status={symbol.status} word={symbol.word} />
                    <Button
                      size="small"
                      pending={approving === entry.id}
                      onClick={async () => {
                        setApproving(entry.id);
                        await queue.approve(entry);
                        setApproving(null);
                      }}
                    >
                      {SERVICE_REVIEW_WORDS.approve}
                    </Button>
                    <MoreMenu
                      size="small"
                      label={SERVICE_REVIEW_WORDS.more(name)}
                      entries={entries}
                    />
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
    </div>
  );
}

// ── Study zones ─────────────────────────────────────────────────────────

/**
 * The zones' row under Study hours' Tools: a `geofences:manage` holder's to
 * change, a `members:view` holder's to read as facts (#2571).
 */
export function StudyZonesRow({ onOpen }: { onOpen: () => void }) {
  const sees = canSeeStudyZones(usePermissionList());
  const query = useGeofences({ enabled: sees });
  if (!sees) return null;
  return (
    <Row
      setting="study-zones"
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

/**
 * The zones, each with its switch, and New zone. A zone, or New zone, opens
 * its map editor in place (#7713); `item` (`?item=<id|new>`, as
 * `studyZoneOutlineAddress` writes it) opens straight to one. The address
 * follows the editor, so a reload or a shared link opens the same place.
 */
export function StudyZonesView({ item }: { item?: string }) {
  const zones = useStudyZones({ tell });
  const { hold } = usePaidWriteHold();
  const [drawing, setDrawing] = useState<string | null>(item ?? null);
  const campus =
    (useCurrentChapter().data as { university?: string | null } | undefined)
      ?.university ?? null;
  const { query, words } = zones;

  const open = (next: string | null) => {
    setDrawing(next);
    goWithinPage(
      next === null
        ? studyZonesAddress()
        : studyZoneOutlineAddress(next === NEW_STUDY_ZONE ? null : next),
      "replace",
    );
  };

  // A role that can't change the zones reads them as facts (#2571); one
  // that can't even list them gets the lock alone.
  const readOnly = zones.canManage ? null : (
    <div className="fr:flex fr:justify-end fr:px-1">
      <ViewOnly why={STUDY_ZONES_WORDS.cantChange} />
    </div>
  );
  if (!zones.canSee) return readOnly;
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

  if (drawing !== null && zones.canManage) {
    const zone =
      drawing === NEW_STUDY_ZONE
        ? null
        : (zones.zones.find((each) => each.id === drawing) ?? undefined);
    if (zone === undefined) {
      return (
        <EmptyLine
          action={
            <Button size="small" onClick={() => open(null)}>
              {STUDY_ZONES_WORDS.title}
            </Button>
          }
        >
          {STUDY_ZONES_WORDS.gone}
        </EmptyLine>
      );
    }
    return (
      <StudyZoneEditor
        key={drawing}
        zone={zone}
        zones={zones.zones}
        campus={campus}
        onClose={() => open(null)}
        onDelete={zones.remove}
        deleting={zones.deleting}
      />
    );
  }

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      {zones.canManage ? (
        <div>
          <Button unmet={hold ?? null} onClick={() => open(NEW_STUDY_ZONE)}>
            <S.plus aria-hidden="true" className="fr:size-icon-small" />
            {STUDY_ZONES_WORDS.newZone}
          </Button>
        </div>
      ) : (
        readOnly
      )}
      {zones.zones.length === 0 ? (
        <EmptyLine>{STUDY_ZONES_WORDS.none}</EmptyLine>
      ) : (
        <Group aria-label={STUDY_ZONES_WORDS.title}>
          {zones.zones.map((zone) => (
            <Row
              key={zone.id}
              title={zone.name}
              meta={studyZoneLine(zone, words)}
              onOpen={zones.canManage ? () => open(zone.id) : undefined}
              trailing={
                zones.canManage ? (
                  <Switch
                    track="points-tools: zone name"
                    label={`${zone.name}: ${STUDY_ZONES_WORDS.on}`}
                    checked={zone.active}
                    disabled={Boolean(hold)}
                    title={hold ?? undefined}
                    onCheckedChange={(next) => void zones.setActive(zone, next)}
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
    </div>
  );
}
