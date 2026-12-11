"use client";

import Link from "next/link";
import { useState } from "react";
import type { components } from "@repo/api-sdk";
import { useDiscordImportProgress } from "@repo/hooks";
import type { ImportRow } from "@repo/hooks/discord-import/import-progress";
import { ERROR_CARD_WORDS } from "@repo/validation";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { FOCUS_CLASS } from "../../ui/focus";
import { Group, Row } from "../../ui/row";
import { LinkButton, SectionHeader } from "../../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../../ui/states";

/** `GET :id/progress`: the import channel by channel, and per category. */
export type ImportProgress = components["schemas"]["DiscordImportProgressDto"];

type WatchedChannel = ImportProgress["running"][number];

/** "3 done · 1 importing · 12 waiting", leaving out what is zero. */
function progressSummary(counts: ImportProgress["counts"]): string {
  return [
    `${counts.completed} done`,
    counts.running > 0 ? `${counts.running} importing` : null,
    counts.pending > 0 ? `${counts.pending} waiting` : null,
    counts.failed > 0 ? `${counts.failed} failed` : null,
    counts.skipped > 0 ? `${counts.skipped} gone from Discord` : null,
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
}

function messages(count: number): string {
  return `${count.toLocaleString()} message${count === 1 ? "" : "s"}`;
}

const LINE_CLASS = "fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted";

/**
 * What See every channel opens on a bot import (#2857): the import channel by
 * channel.
 *
 * The channel importing now, the ones finished last, and the failures, each
 * linking to the Frapp channel it lands in once there is one. The counts come
 * from the server, so the panel stays small on a server of a thousand
 * channels; it polls only while the import is moving.
 *
 * Imported messages never arrive live in an open chat (Realtime leaves out
 * `kind = 'imported'` on purpose), so the panel says that opening a channel
 * shows what has landed so far.
 */
export function ImportWatchPanel({
  importId,
  active,
}: {
  importId: string;
  /** Still moving (queued or running): poll, and speak in the present. */
  active: boolean;
}) {
  const progress = useDiscordImportProgress(importId, { active });
  const { isOffline } = useNetwork();

  // A failed poll keeps the last good read (TanStack Query keeps `data`),
  // flagged as not current below; only a panel with nothing to show falls
  // back to a state. Offline with nothing read, either way a read goes
  // offline (paused, or failed because the API is unreachable), says so.
  if (!progress.data) {
    if (isOffline || progress.isPaused) {
      return (
        <EmptyLine
          action={
            <LinkButton size="meta" onClick={() => void progress.refetch()}>
              {ERROR_CARD_WORDS.retry}
            </LinkButton>
          }
        >
          Channels unavailable offline. Reconnect to see this import’s
          channels.
        </EmptyLine>
      );
    }
    if (progress.isPending) {
      return (
        <Skeleton label="Loading the import’s channels…">
          <Group>
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
          </Group>
        </Skeleton>
      );
    }
    return (
      <ErrorCard
        title="Couldn’t load the import’s channels"
        body="The import itself is unaffected and keeps running. Try again in a moment."
        onRetry={() => void progress.refetch()}
      />
    );
  }

  const data = progress.data;
  const nothingYet =
    data.running.length === 0 &&
    data.recent.length === 0 &&
    data.failed.length === 0;

  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      {/* The last good read stays on screen, but it says it is not current. */}
      {progress.isError ? (
        <p className="fr:m-0 fr:flex fr:flex-wrap fr:gap-x-2 fr:px-1 fr:text-meta fr:text-warn">
          Couldn’t refresh the channels. This is the last update that loaded.
          <LinkButton size="meta" onClick={() => void progress.refetch()}>
            {ERROR_CARD_WORDS.retry}
          </LinkButton>
        </p>
      ) : null}
      <p className={LINE_CLASS}>
        Channels and threads: {progressSummary(data.counts)}
      </p>

      {data.running.length > 0 ? (
        <Section title={active ? "Importing now" : "Stopped at"}>
          {data.running.map((row) => (
            <ChannelRow
              key={row.discord_channel_id}
              row={row}
              detail={
                active
                  ? `${messages(row.imported_count)} so far`
                  : messages(row.imported_count)
              }
            />
          ))}
        </Section>
      ) : null}

      {data.recent.length > 0 ? (
        <Section title={active ? "Finished last" : "Finished"}>
          {data.recent.map((row) => (
            <ChannelRow
              key={row.discord_channel_id}
              row={row}
              detail={messages(row.imported_count)}
            />
          ))}
        </Section>
      ) : null}

      {data.failed.length > 0 ? (
        <Section title="Failed">
          {data.failed.map((row) => (
            <ChannelRow
              key={row.discord_channel_id}
              row={row}
              detail={row.error ?? "No reason was recorded."}
              failed
            />
          ))}
        </Section>
      ) : null}

      <p className={LINE_CLASS}>
        {nothingYet
          ? active
            ? "Waiting for the first channel to start."
            : "No channel was imported."
          : "Imported messages don’t appear live in chat. Open a channel to see what has landed so far."}
      </p>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={title} />
      <Group aria-label={title}>{children}</Group>
    </section>
  );
}

function ChannelRow({
  row,
  detail,
  failed = false,
}: {
  row: WatchedChannel;
  detail: string;
  failed?: boolean;
}) {
  return (
    <Row
      size="compact"
      wrap
      title={`#${row.discord_channel_name}`}
      meta={failed ? <span className="fr:text-bad">{detail}</span> : detail}
      trailing={
        row.target_channel_id ? (
          <Link
            href={chatDeepLink({ channelId: row.target_channel_id })}
            className={cn(
              "fr:rounded-chip fr:text-label fr:font-semibold fr:text-accent-text fr:hover:underline",
              FOCUS_CLASS,
            )}
          >
            Open in chat
            <span className="fr:sr-only"> (#{row.discord_channel_name})</span>
          </Link>
        ) : null
      }
    />
  );
}

/**
 * A bot import's channel panel behind See every channel (#2857), for the
 * states' `channels` slot. An upload's channel rows record neither the order
 * its parts ran in nor a part it skipped, so it has none: its progress stays
 * the message count. Its own open state starts closed on every state, as
 * legacy closed it when a new import started.
 */
export function ImportChannels({
  row,
  moving,
}: {
  row: ImportRow;
  moving: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (row.source !== "bot") return null;
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <div>
        <Button
          size="small"
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
        >
          {open ? "Hide channels" : "See every channel"}
        </Button>
      </div>
      {open ? <ImportWatchPanel importId={row.id} active={moving} /> : null}
    </div>
  );
}
