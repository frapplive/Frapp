"use client";

import { useState, type ReactNode } from "react";
import type { MappingIssue } from "@repo/hooks/discord-import/mapping-issues";
import type { StagedChannel } from "@repo/hooks/discord-import/staged";
import { Button } from "../../ui/button";
import { Group, Row } from "../../ui/row";
import { LinkButton, SectionHeader } from "../../ui/section-header";
import { Switch } from "../../ui/switch";

/** A muted line under a section's header. */
function Line({ children }: { children: ReactNode }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">{children}</p>
  );
}

/**
 * What blocks Continue, each channel's line opening that channel. The same
 * list keeps the shell's Continue greyed.
 */
export function NeedsAttention({
  issues,
  onJump,
}: {
  issues: MappingIssue[];
  onJump: (channelId: string) => void;
}) {
  if (issues.length === 0) {
    return <Line>Nothing needs attention.</Line>;
  }
  return (
    <section
      aria-label="Needs attention"
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader title="Needs attention" count={issues.length} />
      <Group>
        {issues.map((issue, index) => {
          const channelId = issue.channelId;
          return (
            <Row
              key={`${channelId ?? "all"}-${index}`}
              size="compact"
              wrap
              title={issue.message}
              onOpen={channelId ? () => onJump(channelId) : undefined}
              trailing={
                !channelId && issue.retry ? (
                  <LinkButton onClick={issue.retry}>Try again</LinkButton>
                ) : undefined
              }
            />
          );
        })}
      </Group>
    </section>
  );
}

/**
 * The one switch for keeping categories. Group names show in every member's
 * sidebar, so its line says so before anyone turns it on.
 */
export function KeepCategoriesRow({
  keep,
  onChange,
  knowsOrder,
}: {
  keep: boolean;
  onChange: (keep: boolean) => void;
  /** Bot path: the scan read Discord's category order. */
  knowsOrder: boolean;
}) {
  return (
    <Row
      title="Keep Discord’s categories"
      meta={`New channels go into sidebar categories named after Discord’s${knowsOrder ? ", in the same order" : ""}. Every member sees category names.`}
      wrap
      trailing={
        <Switch
          label="Keep Discord’s categories"
          checked={keep}
          onCheckedChange={onChange}
        />
      }
    />
  );
}

/**
 * The channels Discord hides from Frapp's bot: skipped, with how to let
 * the bot read them and, on the bot path, a fresh scan.
 */
export function UnreadableSection({
  channels,
  onRescan,
  rescanning,
}: {
  channels: StagedChannel[];
  onRescan?: () => void;
  rescanning: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  return (
    <section
      aria-label="Frapp can't read these"
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader
        title="Frapp can't read these"
        count={channels.length}
        action={
          onRescan ? (
            <Button size="small" onClick={onRescan} pending={rescanning}>
              {rescanning ? "Scanning…" : "Scan again"}
            </Button>
          ) : undefined
        }
      />
      <Line>
        Discord hides them from the Frapp bot, so they&rsquo;ll be skipped.
      </Line>
      <div className="fr:flex fr:flex-wrap fr:gap-x-4 fr:gap-y-1 fr:px-1">
        <LinkButton
          size="meta"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          {open ? "Hide the list" : "Show which channels"}
        </LinkButton>
        <LinkButton
          size="meta"
          onClick={() => setHowOpen(!howOpen)}
          aria-expanded={howOpen}
        >
          How to import them
        </LinkButton>
      </div>
      {howOpen ? (
        <ul className="fr:m-0 fr:flex fr:list-disc fr:flex-col fr:gap-1 fr:py-1 fr:pl-6 fr:text-meta fr:text-text-muted">
          <li>
            Read-only: on each channel, Edit Channel → Permissions, allow the
            Frapp role View Channel and Read Message History. A category allow
            reaches only channels still synced to it.
          </li>
          <li>
            Quicker: Server Settings → Members → Frapp, give it a role that can
            see them. It gets everything that role can do.
          </li>
          <li>Then scan again.</li>
        </ul>
      ) : null}
      {open ? (
        <Group>
          {channels.map((channel) => (
            <Row
              key={channel.channelId}
              size="compact"
              emphasis="read"
              title={`#${channel.channelName}`}
            />
          ))}
        </Group>
      ) : null}
    </section>
  );
}
