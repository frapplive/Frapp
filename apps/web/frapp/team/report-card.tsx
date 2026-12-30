"use client";

import { useState, type ReactNode } from "react";
import { timeLeftWords } from "@repo/chat-core/chat-timeout";
import { dayDelta, formatDay, formatListTime } from "@repo/formatting";
import {
  useCloseTeamReport,
  useLiftReportedPersonStop,
  useRemoveTeamReportMessage,
  useStopReportedPerson,
  useTeamReportFiles,
  type TeamReport,
} from "@repo/hooks";
import { useHeld, type AskFirstWords } from "@repo/hooks/ask-first";
import {
  CHAT_REPORT_REASON_LABEL,
  chatReportCopy,
  reportAge,
  reportedMessageSubject,
} from "@repo/hooks/chat-report-copy";
import { canTryAgain, failureLine } from "@repo/hooks/error-copy";
import {
  firstNameOf,
  moreLabel,
  SHARED_STOP_LENGTHS,
  TEAM_REPORT_WORDS as WORDS,
  type SharedStopLength,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Face } from "@repo/ui/web/face";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import {
  Skeleton,
  SkeletonControl,
  SkeletonFace,
  SkeletonWords,
} from "@repo/ui/web/skeleton";
import { tellAs } from "@repo/ui/web/toast";
import { AskFirst } from "../chat/moderation-dialogs";
import {
  ReportAttachments,
  ReportedFileLine,
  ReportedWords,
} from "../chat/report-parts";

const CARD_CLASS =
  "fr:flex fr:flex-col fr:gap-3 fr:rounded-group fr:bg-raised fr:p-4";
const HEAD_CLASS = "fr:flex fr:items-center fr:gap-3";
const WORDS_CLASS =
  "fr:flex fr:flex-col fr:gap-2 fr:rounded-control fr:bg-fill-control fr:p-3";
const SAID_CLASS =
  "fr:m-0 fr:text-body fr:wrap-anywhere fr:whitespace-pre-wrap fr:text-text";
const FACTS_CLASS = "fr:m-0 fr:flex fr:flex-col fr:gap-1.5";
const FACT_CLASS = "fr:flex fr:gap-5 fr:text-meta";
const LABEL_CLASS = "fr:w-fact-label-small fr:shrink-0 fr:text-text-muted";
const FOOT_CLASS =
  "fr:flex fr:min-h-control-small fr:items-center fr:justify-end fr:gap-2";

const STOP_SYMBOLS = { week: "time", until_lifted: "lock" } as const;

/** What the card asks about before it does it. */
type Asked = "remove" | SharedStopLength;

/** One report, and what Frapp's team can do about it. */
export function ReportCard({ report, now }: { report: TeamReport; now: Date }) {
  const [asked, setAsked] = useState<Asked | null>(null);
  const actions = useReportActions(report);
  const ask = useAskWords(asked, report);

  const { person, stop } = report;
  const open = report.status === "open";
  const name = person?.name ?? WORDS.accountGone;
  // A stop with an end is over on time, without another read.
  const left = stop?.until ? timeLeftWords(stop.until, now) : null;
  const stopped = stop && (stop.until ? left : WORDS.untilUndone);

  const entries: MenuEntry[] = [];
  if (stopped) {
    entries.push({
      label: WORDS.liftStop,
      icon: "check",
      onSelect: actions.liftStop,
    });
  } else if (report.can_stop) {
    entries.push(
      ...SHARED_STOP_LENGTHS.map((length) => ({
        label: WORDS.stop[length],
        icon: STOP_SYMBOLS[length],
        movesFocus: true,
        onSelect: () => setAsked(length),
      })),
    );
  }
  // Only a message can be taken out of a conversation: one reported whole has
  // none that is the one to remove, and a request is in none.
  const message = report.kind === "message";
  // The count itself filed it, so it has no words, no reason and no reporter.
  const noOneReported = report.kind === "declines";
  if (open && message && !report.message_gone) {
    entries.push({
      label: WORDS.removeMessage,
      icon: "delete",
      danger: true,
      movesFocus: true,
      onSelect: () => setAsked("remove"),
    });
  }

  return (
    <li className={CARD_CLASS} aria-busy={actions.busy || undefined}>
      <div className={HEAD_CLASS}>
        <Face name={name} symbol={person ? undefined : "person"} />
        <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
          <span className="fr:truncate fr:text-body fr:font-semibold fr:text-text">
            {name}
          </span>
          {person?.chapter_name ? (
            <span className="fr:truncate fr:text-meta fr:text-text-muted">
              {person.chapter_name}
            </span>
          ) : null}
        </div>
        <time
          dateTime={report.created_at}
          className="fr:self-start fr:text-meta fr:text-text-faint fr:first-letter:uppercase"
        >
          {reportedWhen(report.created_at, now)}
        </time>
      </div>
      <div className={WORDS_CLASS}>
        {report.kind === "conversation" ? (
          <ol className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2 fr:p-0">
            {report.messages.map((message, index) => (
              <li key={index} className={SAID_CLASS}>
                <ReportedWords words={message.words} />
              </li>
            ))}
          </ol>
        ) : (
          <p className={SAID_CLASS}>
            {noOneReported ? (
              WORDS.declines
            ) : (
              <ReportedWords words={report.words} />
            )}
          </p>
        )}
        {report.attachments.count > 0 ? (
          <CardAttachments report={report} open={open} name={name} />
        ) : null}
        {message && report.message_gone && report.status !== "actioned" ? (
          <span className="fr:text-meta fr:text-text-faint">
            {WORDS.messageGone}
          </span>
        ) : null}
      </div>
      <dl className={FACTS_CLASS}>
        <Fact label={WORDS.facts.reason}>
          {noOneReported ? null : CHAT_REPORT_REASON_LABEL[report.reason]}
        </Fact>
        <Fact label={WORDS.facts.note}>{report.note?.trim()}</Fact>
        <Fact label={WORDS.facts.where}>
          {WORDS.where(report.kind, report.where)}
        </Fact>
        {noOneReported ? null : (
          <Fact label={WORDS.facts.reportedBy}>
            {[
              report.reported_by?.name ?? WORDS.accountGone,
              report.reported_by?.chapter_name,
            ]
              .filter(Boolean)
              .join(", ")}
          </Fact>
        )}
        <Fact label={WORDS.facts.stopped}>{stopped}</Fact>
      </dl>
      <div className={FOOT_CLASS}>
        {open ? (
          <Button
            label={WORDS.close}
            size="small"
            pending={actions.closing}
            disabled={actions.busy}
            onClick={actions.close}
          />
        ) : (
          <span className="fr:mr-auto fr:text-meta fr:text-text-muted">
            {WORDS.closedOn(
              report.status,
              formatDay(report.closed_at, now) ?? "",
            )}
          </span>
        )}
        <MoreMenu label={moreLabel(name)} size="small" entries={entries} />
      </div>
      <AskFirst
        open={asked !== null}
        onClose={() => setAsked(null)}
        danger
        {...ask}
      />
    </li>
  );
}

/** "2 hours ago" today, and before that the day. */
function reportedWhen(at: string, now: Date): string {
  return dayDelta(new Date(at), now) > 0
    ? formatListTime(at, now)
    : reportAge(at, now.getTime());
}

/** A line of the report, or nothing where there is nothing to say. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <div className={FACT_CLASS}>
      <dt className={LABEL_CLASS}>{label}</dt>
      <dd className="fr:m-0 fr:min-w-0 fr:flex-1 fr:wrap-anywhere fr:text-text">
        {children}
      </dd>
    </div>
  );
}

function CardAttachments({
  report,
  open,
  name,
}: {
  report: TeamReport;
  open: boolean;
  name: string;
}) {
  const [shown, setShown] = useState(false);
  const files = useTeamReportFiles(report.id, open && shown);
  const { count } = report.attachments;
  return (
    <ReportAttachments
      count={count}
      before={
        <span className="fr:text-text-muted">
          <ReportedFileLine name={chatReportCopy.attachments.label(count)} />
        </span>
      }
      open={open}
      shown={shown}
      onShow={() => setShown(true)}
      files={files}
      subject={reportedMessageSubject(name, report.words)}
      reason={CHAT_REPORT_REASON_LABEL[report.reason]}
    />
  );
}

/**
 * What the card does at once: closing it, and letting someone write again.
 * One that fails says why and leaves the card, which is read again either way.
 */
function useReportActions(report: TeamReport) {
  const close = useCloseTeamReport();
  const liftStop = useLiftReportedPersonStop();
  const name = goesBy(report);
  const busy = close.isPending || liftStop.isPending;

  const send = (
    action: typeof close | typeof liftStop,
    track: string,
    done: string,
    failed: string,
  ) => {
    const tell = tellAs(track);
    const run = () => {
      action.mutateAsync(report.id).then(
        () => tell(done),
        (error: unknown) =>
          tell(
            failureLine(error, failed, { serverWritesForMembers: true }),
            "failed",
            canTryAgain(error) ? run : undefined,
          ),
      );
    };
    if (!busy) run();
  };
  return {
    busy,
    closing: close.isPending,
    close: () =>
      send(close, "report-card: close", WORDS.done.close, WORDS.failed.close),
    liftStop: () =>
      send(
        liftStop,
        "report-card: lift stop",
        WORDS.done.liftStop(name),
        WORDS.failed.liftStop(name),
      ),
  };
}

/** What the open question says, and does on a yes. */
function useAskWords(asked: Asked | null, report: TeamReport): AskFirstWords {
  const shown = useHeld(asked) ?? "remove";
  const remove = useRemoveTeamReportMessage();
  const stop = useStopReportedPerson();
  const name = goesBy(report);
  if (shown === "remove") {
    const { title, body, commit } = WORDS.confirmRemove;
    return {
      title,
      line: body,
      commit,
      done: WORDS.done.remove,
      failed: WORDS.failed.remove,
      run: () => remove.mutateAsync(report.id),
    };
  }
  const { title, body } = WORDS.confirmStop[shown](name);
  return {
    title,
    line: body,
    commit: WORDS.stopCommit,
    done: WORDS.done.stop(name),
    failed: WORDS.failed.stop(name),
    run: () => stop.mutateAsync({ id: report.id, length: shown }),
  };
}

const goesBy = ({ person }: TeamReport) =>
  firstNameOf(person?.name) ?? WORDS.accountGone;

/** Reports on their way, in their cards' shape. */
export function ReportCardsLoading() {
  return (
    <Skeleton
      label={chatReportCopy.loading}
      className="fr:flex fr:flex-col fr:gap-3"
    >
      <CardShape />
      <CardShape />
      <CardShape />
    </Skeleton>
  );
}

function CardShape() {
  return (
    <div className={CARD_CLASS} aria-hidden="true">
      <div className={HEAD_CLASS}>
        <SkeletonFace size="base" />
        <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
          <SkeletonWords width="short" />
          <SkeletonWords width="medium" size="meta" />
        </div>
      </div>
      <div className={WORDS_CLASS}>
        <SkeletonWords width="long" />
      </div>
      <div className={FACTS_CLASS}>
        {["short", "long", "medium"].map((width) => (
          <div key={width} className={FACT_CLASS}>
            <span className={LABEL_CLASS}>
              <SkeletonWords width="long" size="meta" />
            </span>
            <span className="fr:min-w-0 fr:flex-1">
              <SkeletonWords
                width={width as "short" | "medium" | "long"}
                size="meta"
              />
            </span>
          </div>
        ))}
      </div>
      <div className={FOOT_CLASS}>
        <SkeletonControl size="small" width="pill" />
      </div>
    </div>
  );
}
