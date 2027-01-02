"use client";

import { useState, type ReactNode } from "react";
import {
  useChatOnly,
  useActivityStanding,
  useDeleteServiceEntry,
  useGetServiceProofUrl,
  useMemberDisplayNames,
  usePermissionList,
  useServiceEntries,
  useViewerUserId,
} from "@repo/hooks";
import { onFirstTry } from "@repo/hooks/first-try";
import { failureLine } from "@repo/hooks/error-copy";
import { proofUrlOf } from "@repo/hooks/points-tools";
import {
  durationWords,
  hoursHeadlines,
  logAgainDraft,
  PROFILE_RECORDS_WORDS as WORDS,
  RECORD_COLORS,
  serviceEntries,
  serviceEntryMeta,
  serviceEntrySpoken,
  serviceEntryTitle,
  serviceSymbol,
  serviceStateDetail,
  type HoursView,
  type ServiceEntryModel,
} from "@repo/hooks/profile-records";
import { useMyStudyPage } from "@repo/hooks/study-hours-page";
import { formatDayStub, formatWeekdayDay } from "@repo/formatting";
import { ticket } from "@repo/theme/paper";
import { KindDay } from "@repo/ui/web/kind-mark";
import { TallyTile } from "@repo/ui/web/tally";
import { can, moreLabel } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Face } from "@repo/ui/web/face";
import type { MenuEntry } from "@repo/ui/web/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Plate, PLATE_PRESS_CLASS, PlateRow } from "@repo/ui/web/plate";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow, SkeletonTicket } from "@repo/ui/web/skeleton";
import { errorToast, tellAs, toast } from "@repo/ui/web/toast";
import { ViewWord } from "@repo/ui/web/view-word";
import { useRouter } from "@repo/ui/web/page-move";
import { openBox } from "../shell/box";
import { LOG_HOURS_PATH, serviceEntryAddress } from "../shell/pages";
import { ProofViewer, type Proof } from "./proof-viewer";
import { StudyList } from "./study-list";
import { Symbol } from "@repo/ui/web/symbol";

const tell = tellAs("hours-page: study line");

/**
 * Your hours: approved service hours this semester (against the chapter's
 * goal, only where it set one) and study hours (against what you owe, or this
 * semester's when you owe none), each on a card in its color, then your
 * entries or your sessions, one list at a time, each by its day.
 *
 * An entry says how long it was and where it stands, and opens to its own
 * page in this pane (`ServiceEntryPane`). Study is the solo timer and your
 * sessions (`study-list.tsx`, #8758). Log hours is a box over whatever page
 * is open (`log-hours-dialog.tsx`), so its button asks for it by address.
 *
 * The phone's `frapp/profile/hours-page.tsx` draws the same, in this order.
 */
export function HoursPage({
  view,
  onView,
}: {
  view: HoursView;
  onView: (view: HoursView) => void;
}) {
  const router = useRouter();
  const standing = useActivityStanding();
  const viewerId = useViewerUserId();
  const entriesQuery = useServiceEntries(viewerId ?? undefined, undefined, {
    enabled: Boolean(viewerId),
  });
  const study = useMyStudyPage({ tell });
  const logHours = () => router.push(LOG_HOURS_PATH);
  const mayLog = useMayLogHours();
  const heads = hoursHeadlines(standing.data);
  const entries = serviceEntries(entriesQuery.data);
  // Nothing logged yet: the empty place's own button logs the first.
  const none = entriesQuery.data !== undefined && entries.length === 0;

  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {/* The two numbers stand over everything else, so the page waits for
          them. The form keeps its one place while it does. */}
      {onFirstTry(standing) ? (
        <Skeleton label={WORDS.loadingHours}>
          <SkeletonTicket />
          <SkeletonRow lead="thing" />
          <SkeletonRow lead="thing" />
        </Skeleton>
      ) : (
        <>
          {heads.service || heads.study ? (
            <div className="fr:flex fr:flex-col fr:gap-2">
              <div className="fr:flex fr:gap-3">
                {heads.service ? (
                  <TallyTile color={RECORD_COLORS.service} {...heads.service} />
                ) : null}
                {heads.study ? (
                  <TallyTile color={RECORD_COLORS.study} {...heads.study} />
                ) : null}
              </div>
              {heads.waiting ? (
                <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                  {heads.waiting}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="fr:flex fr:items-center fr:gap-2">
            <ViewWord
              label={WORDS.hoursViews}
              value={view}
              onChange={onView}
              views={[
                {
                  value: "service",
                  label: WORDS.service,
                  count:
                    entriesQuery.data === undefined
                      ? undefined
                      : entries.length,
                },
                {
                  value: "study",
                  label: WORDS.study,
                  count:
                    study.query.data === undefined
                      ? undefined
                      : study.rows.length,
                },
              ]}
            />
            {view === "service" && mayLog && !none ? (
              <div className="fr:ml-auto">
                <Button
                  label={WORDS.logHours}
                  variant="main"
                  size="small"
                  onClick={logHours}
                />
              </div>
            ) : null}
          </div>

          {view === "service" ? (
            entriesQuery.isError && entriesQuery.data === undefined ? (
              <ErrorCard
                title={WORDS.hoursFailed}
                error={entriesQuery.error}
                onRetry={() => void entriesQuery.refetch()}
                retrying={entriesQuery.isFetching}
              />
            ) : entriesQuery.data === undefined ? (
              <Loading />
            ) : entries.length === 0 ? (
              <EmptyPlace
                place="serviceHours"
                onAdd={mayLog ? logHours : undefined}
              />
            ) : (
              <Group aria-label={WORDS.service}>
                {entries.map((entry) => (
                  <ServiceRow key={entry.id} entry={entry} />
                ))}
              </Group>
            )
          ) : (
            <StudyList page={study} />
          )}
        </>
      )}
    </div>
  );
}

/** Filing an entry is `service:log`, and not for an alumnus kept to chat. */
export function useMayLogHours(): boolean {
  const chatOnly = useChatOnly();
  return can("service:log", usePermissionList()) && !chatOnly;
}

function Loading() {
  return (
    <Skeleton label={WORDS.loadingHours}>
      <SkeletonRow lead="thing" />
      <SkeletonRow lead="thing" />
    </Skeleton>
  );
}

/** What you did, how long and where it stands, by its day. */
function ServiceRow({ entry }: { entry: ServiceEntryModel }) {
  const actions = useEntryActions(entry);
  const title = serviceEntryTitle(entry);
  return (
    <>
      {/* The row's own menu (right click), so it stays its group's child
          and keeps its separator (#7919). */}
      <Row
        wrap
        lead={
          <KindDay
            color={RECORD_COLORS.service}
            day={formatDayStub(entry.date)}
          />
        }
        title={title}
        meta={serviceEntryMeta(entry)}
        label={serviceEntrySpoken(entry)}
        track="Service entry"
        href={serviceEntryAddress(entry.id)}
        menu={actions.entries.length > 0 ? actions.entries : undefined}
        menuLabel={moreLabel(title)}
      />
      {actions.over}
    </>
  );
}

/**
 * What can be done to an entry, for its row's right click and its page's
 * "...": View proof when it has some, and on a waiting entry Withdraw, last
 * and in red, asked first (R15Profile, "The three dots on a waiting entry").
 */
function useEntryActions(
  entry: ServiceEntryModel,
  onWithdrawn?: () => void,
): {
  entries: MenuEntry[];
  viewProof: () => void;
  /** What they open over the page: the question, and the proof. */
  over: ReactNode;
} {
  const proofUrl = useGetServiceProofUrl();
  const remove = useDeleteServiceEntry();
  const permissions = usePermissionList();
  // The API withdraws for `service:log` or `service:approve`
  // (`@RequireAnyOfPermissions(SERVICE_LOG, SERVICE_APPROVE)`).
  const mayWithdraw =
    can("service:log", permissions) || can("service:approve", permissions);
  const [asking, setAsking] = useState(false);
  const [proof, setProof] = useState<Proof | null>(null);
  /** A newly signed link, as one lasts only so long. */
  const freshUrl = async () => proofUrlOf(await proofUrl.mutateAsync(entry.id));
  const viewProof = async () => {
    const path = entry.proofPath;
    if (!path || proofUrl.isPending) return;
    try {
      const url = await freshUrl();
      if (url) setProof({ path, url, title: serviceEntryTitle(entry) });
      else errorToast({ line: WORDS.proofFailed });
    } catch (error) {
      errorToast({
        line: failureLine(error, WORDS.proofFailed),
        track: "hours-page: proof failed",
      });
    }
  };
  const entries: MenuEntry[] = [];
  if (entry.proofPath) {
    entries.push({
      label: WORDS.viewProof,
      icon: "document",
      onSelect: () => void viewProof(),
    });
  }
  if (entry.status === "PENDING" && mayWithdraw) {
    if (entries.length > 0) entries.push("separator");
    entries.push({
      label: WORDS.withdraw,
      icon: "delete",
      danger: true,
      onSelect: () => setAsking(true),
    });
  }
  const over = (
    <>
      <ProofViewer
        proof={proof}
        freshUrl={async () => {
          const url = await freshUrl().catch(() => null);
          if (url) setProof((shown) => shown && { ...shown, url });
          return url;
        }}
        onClose={() => setProof(null)}
      />
      <Dialog
        open={asking}
        onOpenChange={(open) => {
          if (!remove.isPending) setAsking(open);
        }}
        title={WORDS.withdrawTitle}
        line={WORDS.withdrawLine}
        actions={
          <>
            <Button
              label={WORDS.cancel}
              size="small"
              disabled={remove.isPending}
              onClick={() => setAsking(false)}
            />
            <Button
              label={WORDS.withdraw}
              size="small"
              variant="danger"
              pending={remove.isPending}
              onClick={() =>
                remove.mutate(entry.id, {
                  onSuccess: () => {
                    setAsking(false);
                    toast({ line: WORDS.withdrawn });
                    onWithdrawn?.();
                  },
                  onError: (error) => {
                    setAsking(false);
                    errorToast({
                      line: failureLine(error, WORDS.withdrawFailed),
                    });
                  },
                })
              }
            />
          </>
        }
      />
    </>
  );
  return { entries, viewProof: () => void viewProof(), over };
}

/**
 * One service entry, opened in the Profile's pane: what you did on a card,
 * with the day, how long, where it stands and who said so, their words and
 * the proof on it. One that was not approved can be logged again: an entry
 * can't be edited, so that is the way forward. Its "..." holds View proof
 * and, while it waits, Withdraw.
 */
export function ServiceEntryPane({
  entry,
  back,
}: {
  entry: ServiceEntryModel;
  /** To the page of your Profile it was opened from. */
  back: { to: string; onBack: () => void };
}) {
  const faces = useMemberDisplayNames();
  const actions = useEntryActions(entry, back.onBack);
  const mayLog = useMayLogHours();
  const reviewer = entry.reviewedBy ? faces.nameFor(entry.reviewedBy) : null;
  return (
    <Pane>
      <PaneHeader
        title={WORDS.entryTitle}
        compact
        back={back}
        more={actions.entries}
      />
      <PaneBody>
        <div className="fr:flex fr:flex-col fr:gap-4">
          <Plate
            color={ticket[RECORD_COLORS.service].stub}
            name={serviceEntryTitle(entry)}
          >
            <PlateRow
              label={WORDS.day}
              value={formatWeekdayDay(entry.date) ?? undefined}
            />
            <PlateRow
              label={WORDS.howLong}
              value={durationWords(entry.minutes)}
            />
            <PlateRow
              label={serviceSymbol(entry.status).word}
              value={(atClass) => (
                <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-2">
                  {reviewer && entry.reviewedBy ? (
                    <Face
                      size="small"
                      name={reviewer}
                      src={faces.avatarFor(entry.reviewedBy)}
                      tint={faces.avatarTintFor(entry.reviewedBy)}
                    />
                  ) : null}
                  <span className={atClass}>
                    {serviceStateDetail(entry, reviewer)}
                  </span>
                </span>
              )}
            />
            {entry.status === "REJECTED" && entry.reviewComment ? (
              <PlateRow label={entry.reviewComment} />
            ) : null}
            {entry.proofPath ? (
              <PlateRow
                label={WORDS.viewProof}
                around={(row) => (
                  <button
                    type="button"
                    className={PLATE_PRESS_CLASS}
                    onClick={actions.viewProof}
                  >
                    {row}
                  </button>
                )}
              >
                <Symbol name="open" size="small" />
              </PlateRow>
            ) : null}
          </Plate>
          {entry.status === "REJECTED" && mayLog ? (
            <div>
              <Button
                label={WORDS.logAgain}
                size="small"
                onClick={() =>
                  openBox({
                    kind: "log-hours",
                    draft: logAgainDraft(entry),
                    from: null,
                  })
                }
              />
            </div>
          ) : null}
        </div>
      </PaneBody>
      {actions.over}
    </Pane>
  );
}
