"use client";

import Link from "next/link";
import { Bot, ChevronRight, CircleAlert, FileUp } from "lucide-react";
import { useState, type ReactNode } from "react";
import { formatDay } from "@repo/formatting";
import { useDiscordImports } from "@repo/hooks";
import {
  DISCORD_IMPORT_COPY,
  discordCategoryDoneLabel,
} from "@repo/validation";
import {
  importPercent,
  purgeProgress,
  type ImportRow,
} from "@repo/hooks/discord-import/import-progress";
import {
  groupWarnings,
  KEPT_WARNINGS,
} from "@repo/hooks/discord-import/import-warnings";
import {
  categoryTiles,
  importTotals,
  useBotImportProgress,
  type CategoryProgress,
} from "@repo/hooks/discord-import/category-progress";
import { purgeLine } from "@repo/hooks/discord-import/delete-import-copy";
import { importRowState } from "@repo/hooks/discord-import/current-import";
import type { ImportSource } from "@repo/hooks/discord-import/staged";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { Face } from "../../ui/face";
import { Group, Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section-header";
import { EmptyLine } from "../../ui/states";
import { StatusSymbol } from "../../ui/status-symbol";
import {
  ArrivalCategories,
  ArrivalMark,
  ArrivalSweep,
  useArrival,
  useCountUp,
} from "./arrival";

function count(value: number): string {
  return value.toLocaleString("en-US");
}

/** "6 messages", "1 message". */
function counted(value: number, one: string, many: string): string {
  return `${count(value)} ${value === 1 ? one : many}`;
}

const LINE_CLASS = "fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted";
const STACK_CLASS = "fr:flex fr:flex-col fr:gap-1";

/** A whole percent as a bar, with the figure a reader hears. */
function Meter({ percent, label }: { percent: number; label: string }) {
  return (
    <div className={STACK_CLASS}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="fr:h-1 fr:overflow-hidden fr:rounded-full fr:bg-fill-active"
      >
        <div
          className="fr:h-full fr:bg-text-muted fr:transition-all"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className={cn(LINE_CLASS, "fr:tabular-nums")}>{percent}%</p>
    </div>
  );
}

/** A value row's figure, at the row's end. */
function Value({
  children,
  shown,
  full,
}: {
  children?: ReactNode;
  /** While a number counts up: what the screen draws; a reader gets `full`. */
  shown?: string;
  full?: string;
}) {
  return (
    <span
      data-value=""
      className="fr:truncate fr:text-label fr:tabular-nums fr:text-text-muted"
    >
      {full === undefined ? (
        children
      ) : shown === full ? (
        full
      ) : (
        <>
          <span aria-hidden="true">{shown}</span>
          <span className="fr:sr-only">{full}</span>
        </>
      )}
    </span>
  );
}

function Opens() {
  return (
    <ChevronRight
      aria-hidden="true"
      className="fr:size-icon-small fr:text-text-faint"
    />
  );
}

/** A line about an import that isn't the current one, with its one action. */
function Notice({
  children,
  action,
}: {
  children: ReactNode;
  action: ReactNode;
}) {
  return (
    <Group>
      <Row size="compact" wrap title={children} trailing={action} />
    </Group>
  );
}

/**
 * Nothing imported yet (P3HDiscord, #7697): how it should come over, the two
 * ways in as rows (picking one opens the wizard past its own first step),
 * then what comes over. Two genuine ways in, not a primary and a fallback:
 * the upload keeps working if Discord ever refuses the shared bot, and is
 * the only one when a chapter can't install apps. Where the bot isn't
 * usable, Connect stays, greyed, and says why.
 */
export function ImportLanding({
  botAvailable,
  onPick,
  lastDeleted,
  onDismissDeleted,
  unfinished,
  onDeleteUnfinished,
  deleting,
}: {
  botAvailable: boolean;
  onPick: (source: ImportSource) => void;
  /** The last import, deleted, until the admin dismisses the line. */
  lastDeleted: ImportRow | null;
  onDismissDeleted: () => void;
  /** An import set up part-way and left, which may hold an uploaded export. */
  unfinished: ImportRow | null;
  onDeleteUnfinished: () => void;
  deleting: boolean;
}) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {unfinished ? (
        <Notice
          action={
            <Button
              size="small"
              pending={deleting}
              onClick={onDeleteUnfinished}
            >
              Delete
            </Button>
          }
        >
          An import
          {unfinished.guild_name ? ` from ${unfinished.guild_name}` : ""} was
          set up and not started. Delete it to remove anything uploaded for it.
        </Notice>
      ) : null}

      {lastDeleted ? (
        <Notice
          action={
            <Button size="small" onClick={onDismissDeleted}>
              Dismiss
            </Button>
          }
        >
          The import from {lastDeleted.guild_name ?? "your Discord server"} was
          deleted.
        </Notice>
      ) : null}

      <section className={STACK_CLASS}>
        <SectionHeader title="How should it come over?" />
        <Group>
          <Row
            lead={
              <Face name="Connect Discord" shape="thing" size="medium">
                <Bot aria-hidden="true" className="fr:size-icon-small" />
              </Face>
            }
            title="Connect your server"
            emphasis={botAvailable ? "normal" : "read"}
            meta={
              botAvailable
                ? DISCORD_IMPORT_COPY.connectLine
                : DISCORD_IMPORT_COPY.connectUnavailable
            }
            onOpen={botAvailable ? () => onPick("bot") : undefined}
            trailing={botAvailable ? <Opens /> : undefined}
          />
          <Row
            lead={
              <Face name="Upload an export" shape="thing" size="medium">
                <FileUp aria-hidden="true" className="fr:size-icon-small" />
              </Face>
            }
            title={DISCORD_IMPORT_COPY.upload}
            meta={DISCORD_IMPORT_COPY.uploadLine}
            onOpen={() => onPick("upload")}
            trailing={<Opens />}
          />
        </Group>
      </section>

      <section className={STACK_CLASS}>
        <SectionHeader title="What comes over" />
        <Group>
          <Row
            title="Channels and their messages"
            meta="Authors show as names on messages, not accounts"
            trailing={<StatusSymbol status="done" word="Comes over" />}
          />
          <Row
            title="Roles"
            meta="Matched to yours; nobody is put in a role"
            trailing={<StatusSymbol status="done" word="Comes over" />}
          />
          <Row
            title="Members"
            meta="They join Frapp by invite, as anyone does"
            trailing={
              <StatusSymbol status="excused" word="Doesn't come over" />
            }
          />
        </Group>
        <p className={LINE_CLASS}>{DISCORD_IMPORT_COPY.startFootnote}</p>
      </section>
    </div>
  );
}

/**
 * The running import's Discord categories as rows (#6031): each one's name
 * and how many of its channels and threads are done, green once the last one
 * finishes.
 */
function CategoryRows({ categories }: { categories: CategoryProgress[] }) {
  const tiles = categoryTiles(categories);
  if (tiles.length === 0) return null;
  return (
    <section className={STACK_CLASS}>
      <SectionHeader title="Progress by Discord category" />
      <Group aria-label="Progress by Discord category">
        {tiles.map((tile) => (
          <Row
            key={tile.key}
            size="compact"
            title={tile.name}
            trailing={
              <span
                data-finished={tile.finished ? "" : undefined}
                className={cn(
                  "fr:text-label fr:tabular-nums",
                  tile.finished ? "fr:text-ok" : "fr:text-text-muted",
                )}
              >
                {discordCategoryDoneLabel(tile.done, tile.total)}
                {tile.failed > 0 ? (
                  <span className="fr:text-bad">
                    {" "}
                    · {count(tile.failed)} failed
                  </span>
                ) : null}
              </span>
            }
          />
        ))}
      </Group>
    </section>
  );
}

/** Importing: a count that only climbs, and the way to stop. */
export function ImportRunning({
  row,
  onStop,
  stopping,
  channels,
}: {
  row: ImportRow;
  onStop: () => void;
  stopping: boolean;
  /** The channel panel's slot (`ImportChannels`). */
  channels: ReactNode;
}) {
  const percent = importPercent(row);
  const hasChannelCounts =
    row.channels_total !== null && row.channels_total !== undefined;
  const progress = useBotImportProgress(row, true).data;
  // The worker reads one channel or thread at a time.
  const now = row.status === "running" ? progress?.running[0] : undefined;
  return (
    <section
      aria-labelledby="discord-import-running"
      className="fr:flex fr:flex-col fr:gap-4"
    >
      <div className={STACK_CLASS}>
        <p className="fr:m-0 fr:px-1 fr:text-label fr:font-semibold fr:text-text-muted">
          {row.status === "ready"
            ? DISCORD_IMPORT_COPY.rowState.waiting
            : "Importing"}
          {row.guild_name ? ` · ${row.guild_name}` : ""}
        </p>
        <h2
          id="discord-import-running"
          className="fr:m-0 fr:px-1 fr:text-title fr:font-semibold fr:tabular-nums fr:text-text"
        >
          {counted(row.imported_messages, "message", "messages")} in so far
        </h2>
        <p className={LINE_CLASS}>
          {hasChannelCounts
            ? `${count(row.channels_done ?? 0)} of ${count(row.channels_total as number)} channels and threads done. `
            : ""}
          {/* While the worker waits out a temporary error, its note takes
            this line's place, so the page says "paused" rather than
            looking stalled (#1692). */}
          {row.error ??
            "You can close this tab. You'll get a notification when it finishes."}
        </p>
      </div>
      {percent !== null ? (
        <Meter percent={percent} label="Import progress" />
      ) : null}
      {now ? (
        <p className="fr:m-0 fr:px-1 fr:text-label fr:text-text">
          Now importing{" "}
          <span className="fr:font-semibold">#{now.discord_channel_name}</span>
          <span className="fr:tabular-nums fr:text-text-muted">
            {" "}
            · {counted(now.imported_count, "message", "messages")}
          </span>
        </p>
      ) : null}
      <CategoryRows categories={progress?.categories ?? []} />
      {channels}
      <div className="fr:flex fr:justify-end">
        <Button pending={stopping} onClick={onStop}>
          Stop import
        </Button>
      </div>
    </section>
  );
}

/** A purge in progress: the messages counted down. */
export function ImportDeleting({ row }: { row: ImportRow }) {
  const progress = purgeProgress(row);
  return (
    <section
      aria-labelledby="discord-import-deleting"
      className="fr:flex fr:flex-col fr:gap-3"
    >
      <h2
        id="discord-import-deleting"
        className="fr:m-0 fr:px-1 fr:text-title fr:font-semibold fr:text-text"
      >
        Deleting the import
      </h2>
      {/* The worker's "paused" note stands in for the count, as it does
        while importing (#1692). */}
      <p className={LINE_CLASS}>{row.error ?? purgeLine(row)}</p>
      {progress && progress.left > 0 ? (
        <Meter percent={progress.percent} label="Deletion progress" />
      ) : null}
    </section>
  );
}

const FINISHED_TITLE: Record<string, string> = {
  completed: DISCORD_IMPORT_COPY.finishedDescription,
  failed: "The import stopped on an error.",
  cancelled: "The import was stopped.",
};

/**
 * Done, or stopped part-way (#6031): the state line (with the landing's check
 * mark on a completed import), the Import group's value rows (what came
 * over, and what didn't as a page of its own), then Delete import alone in
 * the last group. Resume stays a button under the state line for an import
 * that failed.
 */
export function ImportFinished({
  row,
  onDelete,
  deleting,
  onResume,
  resuming,
  channels,
  onOpenIssues,
}: {
  row: ImportRow;
  onDelete: () => void;
  deleting: boolean;
  onResume: () => void;
  resuming: boolean;
  channels: ReactNode;
  /** Opens what didn't come over (`ImportIssues`). */
  onOpenIssues?: () => void;
}) {
  const done = row.status === "completed";
  // A deletion that failed part-way leaves the import `failed` too (#2944):
  // the import itself came over, so it must not read as an import that broke.
  const purged = row.purged_messages ?? 0;
  const deletionFailed = row.status === "failed" && purged > 0;
  // An import that failed picks up where it stopped when started again; one
  // the admin stopped, or whose deletion failed, does not.
  const resumable = row.status === "failed" && !deletionFailed;
  const stateLine = deletionFailed
    ? "The deletion stopped on an error."
    : (FINISHED_TITLE[row.status] ?? "The import stopped.");
  const warned = row.warnings?.length ?? 0;
  const since = formatDay(row.messages_after);
  const finishedOn = row.completed_at ? formatDay(row.completed_at) : null;
  // A completed bot import counts its channels and threads apart; until that
  // read lands, or on an upload, the row's combined count stands in. One
  // stopped part-way counts only what it got through, which the categories
  // don't split, so nothing is read for it.
  const progress = useBotImportProgress(row, false, done);
  const categories = progress.data?.categories;
  const totals = done && categories?.length ? importTotals(categories) : null;
  // The landing (#3493): once, on a completed import this browser hasn't
  // landed yet. A bot import's landing waits for its categories, so none
  // arrive mid-moment; an upload has none.
  const arrival = useArrival(row, row.source !== "bot" || !progress.isPending);
  const { playing } = arrival;
  const messages = useCountUp(row.imported_messages, arrival);
  const tiles = done && categories ? categoryTiles(categories) : [];
  // Done, every channel it read; stopped part-way, the ones it got through,
  // since the rest never came over.
  const channelCount = totals
    ? totals.channels + totals.threads
    : done && typeof row.channels_total === "number"
      ? row.channels_total
      : !done && typeof row.channels_done === "number"
        ? row.channels_done
        : null;
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <div className="fr:flex fr:flex-col fr:gap-3">
        <p className="fr:m-0 fr:flex fr:items-center fr:gap-2 fr:px-1 fr:text-body fr:text-text">
          {done ? <ArrivalMark {...arrival} /> : null}
          {stateLine}
        </p>
        {row.error ? (
          <p className={cn(LINE_CLASS, "fr:text-bad")}>{row.error}</p>
        ) : null}
        {resumable ? (
          <div className="fr:flex fr:flex-col fr:items-start fr:gap-1.5">
            <Button variant="main" pending={resuming} onClick={onResume}>
              {DISCORD_IMPORT_COPY.resumeImport}
            </Button>
            <p className={LINE_CLASS}>
              It picks up where it stopped. Nothing already imported comes in
              twice.
            </p>
          </div>
        ) : null}
      </div>

      <section className={STACK_CLASS}>
        <SectionHeader title={DISCORD_IMPORT_COPY.importGroup} />
        <div className="fr:relative fr:overflow-hidden fr:rounded-group">
          <Group aria-label={DISCORD_IMPORT_COPY.importGroup}>
            {row.guild_name ? (
              <Row
                title={DISCORD_IMPORT_COPY.server}
                trailing={<Value>{row.guild_name}</Value>}
              />
            ) : null}
            <Row
              title={DISCORD_IMPORT_COPY.messages}
              meta={since ? `Since ${since}` : undefined}
              trailing={
                <Value
                  shown={count(messages)}
                  full={count(row.imported_messages)}
                />
              }
            />
            <Row
              title={DISCORD_IMPORT_COPY.files}
              trailing={<Value>{count(row.attachments_imported)}</Value>}
            />
            {channelCount !== null ? (
              <Row
                title={DISCORD_IMPORT_COPY.channels}
                meta={
                  totals
                    ? `${counted(totals.channels, "channel", "channels")} and ${counted(totals.threads, "thread", "threads")}`
                    : done
                      ? undefined
                      : "Done before it stopped"
                }
                trailing={<Value>{count(channelCount)}</Value>}
              />
            ) : null}
            {done && finishedOn ? (
              <Row
                title={DISCORD_IMPORT_COPY.finished}
                trailing={<Value>{finishedOn}</Value>}
              />
            ) : null}
            {purged > 0 ? (
              // A deletion that failed part-way (#2944).
              <Row
                title="Already deleted"
                trailing={<Value>{count(purged)}</Value>}
              />
            ) : null}
            {warned > 0 ? (
              <Row
                lead={
                  <CircleAlert
                    aria-hidden="true"
                    className="fr:size-icon-small fr:text-text-muted"
                  />
                }
                title={DISCORD_IMPORT_COPY.issues}
                onOpen={onOpenIssues}
                trailing={
                  <>
                    <Value>{count(warned)}</Value>
                    {onOpenIssues ? <Opens /> : null}
                  </>
                }
              />
            ) : null}
          </Group>
          <ArrivalSweep playing={playing} />
        </div>
      </section>

      <ArrivalCategories tiles={tiles} playing={playing} />

      {done ? (
        <div>
          <Button asChild>
            <Link href="/chat">Open chat</Link>
          </Button>
        </div>
      ) : null}

      {channels}

      <section className={STACK_CLASS}>
        <Group>
          <Row
            size="compact"
            title={
              <span className="fr:text-bad">
                {DISCORD_IMPORT_COPY.deleteImport}
              </span>
            }
            // Held while a delete is in flight: one press is one purge.
            onOpen={deleting ? undefined : onDelete}
          />
        </Group>
        <p className={LINE_CLASS}>{DISCORD_IMPORT_COPY.deleteFootnote}</p>
      </section>
    </div>
  );
}

/**
 * What didn't come over (`page=issues`, #6031), opened from a finished
 * import's row: the import's warnings grouped by reason, each reason's lines
 * folded under it. The page's title and way back are the shell's.
 */
export function ImportIssues({ row }: { row: ImportRow }) {
  const groups = groupWarnings(row.warnings ?? []);
  const warned = row.warnings?.length ?? 0;
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  if (groups.length === 0) {
    return (
      <Group>
        <EmptyLine>Everything came over.</EmptyLine>
      </Group>
    );
  }
  const fold = (key: string, folded: boolean) =>
    setOpen((was) => {
      const next = new Set(was);
      if (folded) next.delete(key);
      else next.add(key);
      return next;
    });
  return (
    <div
      role="group"
      aria-label={DISCORD_IMPORT_COPY.issues}
      className="fr:flex fr:flex-col fr:gap-3"
    >
      {groups.map((group) => {
        const folded = !open.has(group.key);
        return (
          <section key={group.key} className={STACK_CLASS}>
            <SectionHeader
              title={group.title}
              count={count(group.items.length)}
              folded={folded}
              onFoldedChange={(next) => fold(group.key, next)}
            />
            {folded ? null : (
              <Group aria-label={group.title}>
                {group.items.map((item, index) => (
                  <Row
                    key={`${group.key}-${index}`}
                    size="compact"
                    emphasis="read"
                    title={item}
                  />
                ))}
              </Group>
            )}
          </section>
        );
      })}
      {warned >= KEPT_WARNINGS ? (
        <p className={LINE_CLASS}>Only the last {KEPT_WARNINGS} are kept.</p>
      ) : null}
    </div>
  );
}

/**
 * The Chat page's Discord import row's value: the import's state, read from
 * the list the import's own page reads (one cached query, polled while an
 * import moves). Nothing until it loads, and nothing if it fails: the row
 * still opens the page, which says what went wrong.
 */
export function DiscordImportRowValue() {
  const imports = useDiscordImports();
  if (!imports.data) return null;
  return <>{importRowState(imports.data as ImportRow[])}</>;
}
