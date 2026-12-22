"use client";

import { useState, type ReactNode } from "react";
import {
  useActivityStanding,
  useDeleteServiceEntry,
  useGeofences,
  useGetServiceProofUrl,
  useMemberDisplayNames,
  usePermissionList,
  useServiceEntries,
  useStudySessions,
  useViewerUserId,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  hoursHeadlines,
  logAgainDraft,
  PROFILE_RECORDS_WORDS as WORDS,
  serviceEntries,
  serviceEntryMeta,
  serviceEntryTitle,
  serviceSymbol,
  serviceSymbolDetail,
  STUDY_ROWS_SHOWN,
  studyLine,
  type HoursHeadline,
  type HoursView,
  type ServiceEntryModel,
} from "@repo/hooks/profile-records";
import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import { useOpenWhenAsked } from "@repo/hooks/use-open-when-asked";
import { selectSessions } from "@repo/hooks/study/session";
import { selectZoneNames } from "@repo/hooks/study/zones";
import { can, moreLabel } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import type { MenuEntry } from "../ui/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group, Row } from "../ui/row";
import { ViewSwitch } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { errorToast, toast } from "../ui/toast";
import { useLogHours } from "./log-hours-dialog";
import { usePointWords } from "@repo/hooks/use-point-words";
import { S } from "../ui/symbol";

/**
 * Your Profile's Hours tab (#6454 step 3D6, #7438; R9bHours, R15Profile):
 * two numbers, approved service hours this semester (against the chapter's
 * goal, only where it set one) and study hours this week, then one list at
 * a time under a Service / Study switch.
 *
 * Service entries wear their state as a symbol, the word on hover (a green
 * check, a yellow clock, a red cross), and open to the entry's own page in
 * this pane (`ServiceEntryPane`). Study rows are `studyLine`, the rule the
 * phone's list draws too: no symbol unless the session credited nothing,
 * since study has no approval (Paul, 2026-11-28), and the newest
 * `STUDY_ROWS_SHOWN`. The web lists sessions without starting one, which
 * only the phone can.
 *
 * The switch's place is the pane's, so an address opens Hours on Service
 * or Study (`?open=service|study`, 3D7 #7439), and New's Log hours
 * (`logRequested`) opens the form once the member may file one.
 *
 * The phone's `frapp/profile/hours-tab.tsx` draws the same, in this order.
 */
export function HoursTab({
  zonesOn,
  onOpenEntry,
  view,
  onView,
  logRequested = false,
  onLogOpened,
}: {
  /** Whether study zones are on, so a session can be named by its place. */
  zonesOn: boolean;
  onOpenEntry: (entry: ServiceEntryModel) => void;
  view: HoursView;
  onView: (view: HoursView) => void;
  /** New's Log hours named in the address: open the form, once. */
  logRequested?: boolean;
  /** Called once the asked-for form is open, to drop the mark. */
  onLogOpened?: () => void;
}) {
  const words = usePointWords();
  const standing = useActivityStanding();
  const viewerId = useViewerUserId();
  const entriesQuery = useServiceEntries(viewerId ?? undefined, undefined, {
    enabled: Boolean(viewerId),
  });
  const studyQuery = useStudySessions();
  const zones = useGeofences({ enabled: zonesOn });
  const log = useLogHours();
  // Filing an entry is `service:log`, as the legacy log screens gate it.
  const mayLog = can("service:log", usePermissionList());
  useOpenWhenAsked(logRequested && mayLog, () => log.open(), onLogOpened);
  const heads = hoursHeadlines(standing.data);
  const entries = serviceEntries(entriesQuery.data);
  const sessions = selectSessions(studyQuery.data);
  const zoneNames = selectZoneNames(zones.data);

  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {heads.service || heads.study ? (
        <div className="fr:flex fr:flex-col fr:gap-2">
          <div className="fr:flex fr:gap-2">
            {heads.service ? <Tile head={heads.service} /> : null}
            {heads.study ? <Tile head={heads.study} /> : null}
          </div>
          {heads.waiting ? (
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {heads.waiting}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="fr:flex fr:items-center fr:gap-2">
        <ViewSwitch
          size="small"
          label={WORDS.hoursViews}
          value={view}
          onChange={onView}
          views={[
            {
              value: "service",
              label: WORDS.service,
              count:
                entriesQuery.data === undefined ? undefined : entries.length,
            },
            {
              value: "study",
              label: WORDS.study,
              count:
                studyQuery.data === undefined ? undefined : sessions.length,
            },
          ]}
        />
        {view === "service" && mayLog ? (
          <Button
            variant="main"
            size="small"
            className="fr:ml-auto"
            onClick={() => log.open()}
          >
            {WORDS.logHours}
          </Button>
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
          <EmptyLine>{WORDS.noService}</EmptyLine>
        ) : (
          <Group aria-label={WORDS.service}>
            {entries.map((entry) => (
              <ServiceRow key={entry.id} entry={entry} onOpen={onOpenEntry} />
            ))}
          </Group>
        )
      ) : studyQuery.isError && studyQuery.data === undefined ? (
        <ErrorCard
          title={WORDS.hoursFailed}
          error={studyQuery.error}
          onRetry={() => void studyQuery.refetch()}
          retrying={studyQuery.isFetching}
        />
      ) : studyQuery.data === undefined ? (
        <Loading />
      ) : sessions.length === 0 ? (
        <EmptyLine>{WORDS.noStudy}</EmptyLine>
      ) : (
        <Group aria-label={WORDS.study}>
          {sessions.slice(0, STUDY_ROWS_SHOWN).map((session) => {
            const line = studyLine(
              session,
              session.geofenceId
                ? (zoneNames.get(session.geofenceId) ?? null)
                : null,
              new Date(),
              words,
            );
            return (
              <Row
                key={line.id}
                title={line.title}
                meta={line.meta}
                trailing={
                  <>
                    <span className="fr:text-meta fr:text-text-muted">
                      {line.duration}
                    </span>
                    {line.noCredit ? (
                      <StatusSymbol
                        status="excused"
                        word={line.noCredit.word}
                        detail={line.noCredit.detail}
                      />
                    ) : null}
                  </>
                }
              />
            );
          })}
        </Group>
      )}
      {log.dialog}
    </div>
  );
}

function Loading() {
  return (
    <Skeleton label={WORDS.loadingHours}>
      <SkeletonRow lead="none" />
      <SkeletonRow lead="none" />
    </Skeleton>
  );
}

/** One of the two numbers: "3 of 5 service hours". */
function Tile({ head }: { head: HoursHeadline }) {
  return (
    <div
      aria-label={head.spoken}
      role="group"
      className="fr:min-w-0 fr:flex-1 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3"
    >
      <p
        aria-hidden="true"
        className="fr:m-0 fr:flex fr:items-baseline fr:gap-1.5"
      >
        <span className="fr:text-display fr:tabular-nums fr:text-text">
          {head.figure}
        </span>
        {head.of ? (
          <span className="fr:text-meta fr:text-text-muted">{head.of}</span>
        ) : null}
      </p>
      <p aria-hidden="true" className="fr:m-0 fr:text-meta fr:text-text-muted">
        {head.label}
      </p>
    </div>
  );
}

/** A service row: what you did, the day and how long, and its symbol. */
function ServiceRow({
  entry,
  onOpen,
}: {
  entry: ServiceEntryModel;
  onOpen: (entry: ServiceEntryModel) => void;
}) {
  const faces = useMemberDisplayNames();
  const actions = useEntryActions(entry);
  const symbol = serviceSymbol(entry.status);
  const title = serviceEntryTitle(entry);
  return (
    <>
      {/* The row's own menu (right click), so it stays its group's child
          and keeps its separator (#7919). */}
      <Row
        title={title}
        meta={serviceEntryMeta(entry)}
        onOpen={() => onOpen(entry)}
        menu={actions.entries.length > 0 ? actions.entries : undefined}
        menuLabel={moreLabel(title)}
        trailing={
          <StatusSymbol
            status={symbol.status}
            word={symbol.word}
            detail={serviceSymbolDetail(
              entry,
              entry.reviewedBy ? faces.nameFor(entry.reviewedBy) : null,
            )}
          />
        }
      />
      {actions.dialog}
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
): { entries: MenuEntry[]; viewProof: () => void; dialog: ReactNode } {
  const proofUrl = useGetServiceProofUrl();
  const remove = useDeleteServiceEntry();
  const permissions = usePermissionList();
  // The API withdraws for `service:log` or `service:approve`
  // (`@RequireAnyOfPermissions(SERVICE_LOG, SERVICE_APPROVE)`).
  const mayWithdraw =
    can("service:log", permissions) || can("service:approve", permissions);
  const [asking, setAsking] = useState(false);
  const viewProof = () => {
    proofUrl.mutate(entry.id, {
      onSuccess: (data) => {
        const url =
          data && typeof data === "object" && "url" in data
            ? (data as { url?: unknown }).url
            : null;
        if (typeof url === "string" && url) {
          window.open(url, "_blank", "noopener,noreferrer");
        } else {
          errorToast({ line: WORDS.proofFailed });
        }
      },
      onError: (error) =>
        errorToast({
          line: failureLine(error, WORDS.proofFailed),
          track: "hours-tab: proof failed",
        }),
    });
  };
  const entries: MenuEntry[] = [];
  if (entry.proofPath) {
    entries.push({
      label: WORDS.viewProof,
      icon: <S.document />,
      onSelect: viewProof,
    });
  }
  if (entry.status === "PENDING" && mayWithdraw) {
    if (entries.length > 0) entries.push("separator");
    entries.push({
      label: WORDS.withdraw,
      icon: <S.delete />,
      danger: true,
      onSelect: () => setAsking(true),
    });
  }
  const dialog = (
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
            size="small"
            disabled={remove.isPending}
            onClick={() => setAsking(false)}
          >
            {WORDS.cancel}
          </Button>
          <Button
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
          >
            {WORDS.withdraw}
          </Button>
        </>
      }
    />
  );
  return { entries, viewProof, dialog };
}

/**
 * One service entry, opened in the Profile's pane (R15Profile, "An entry
 * that was not approved, opened"): what you did, the day and how long, its
 * state, and for one that was not approved who said no and their words,
 * then its proof and "Log it again". An entry can't be edited, so that is
 * the way forward. Its "..." holds View proof and, while it waits, Withdraw.
 */
export function ServiceEntryPane({
  entry,
  width,
  onBack,
}: {
  entry: ServiceEntryModel;
  width: "side" | "fill";
  onBack: () => void;
}) {
  const faces = useMemberDisplayNames();
  const actions = useEntryActions(entry, onBack);
  const log = useLogHours();
  const mayLog = can("service:log", usePermissionList());
  const symbol = serviceSymbol(entry.status);
  const reviewer = entry.reviewedBy ? faces.nameFor(entry.reviewedBy) : null;
  return (
    <Pane width={width}>
      <PaneHeader
        title={WORDS.entryTitle}
        compact
        back={{ to: OWN_PROFILE_WORDS.hours, onBack }}
        more={actions.entries}
      />
      <PaneBody>
        <div className="fr:flex fr:flex-col fr:gap-4">
          <div>
            <h2 className="fr:m-0 fr:text-heading">
              {serviceEntryTitle(entry)}
            </h2>
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {serviceEntryMeta(entry)}
            </p>
          </div>
          <div className="fr:flex fr:items-center fr:gap-1.5 fr:text-label fr:text-text">
            <StatusSymbol status={symbol.status} word={symbol.word} />
            <span aria-hidden="true">{symbol.word}</span>
          </div>
          {entry.status === "REJECTED" && (reviewer || entry.reviewComment) ? (
            <figure className="fr:m-0 fr:flex fr:flex-col fr:gap-2 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3">
              {reviewer && entry.reviewedBy ? (
                <figcaption className="fr:flex fr:items-center fr:gap-2 fr:text-label fr:font-semibold fr:text-text">
                  <Face
                    size="small"
                    name={reviewer}
                    src={faces.avatarFor(entry.reviewedBy)}
                    tint={faces.avatarTintFor(entry.reviewedBy)}
                  />
                  {reviewer}
                </figcaption>
              ) : null}
              {entry.reviewComment ? (
                <blockquote className="fr:m-0 fr:whitespace-pre-line fr:text-body fr:text-text">
                  {entry.reviewComment}
                </blockquote>
              ) : null}
            </figure>
          ) : null}
          {entry.proofPath ? (
            <Group aria-label={WORDS.proof}>
              <Row
                title={WORDS.proof}
                trailing={
                  <Button size="small" onClick={actions.viewProof}>
                    {WORDS.view}
                  </Button>
                }
              />
            </Group>
          ) : null}
          {entry.status === "REJECTED" && mayLog ? (
            <div>
              <Button
                size="small"
                onClick={() => log.open(logAgainDraft(entry))}
              >
                {WORDS.logAgain}
              </Button>
            </div>
          ) : null}
        </div>
      </PaneBody>
      {actions.dialog}
      {log.dialog}
    </Pane>
  );
}
