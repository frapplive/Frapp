"use client";

import { S } from "../../ui/symbol";
import { useMemo, useState, type ReactNode } from "react";
import { useCategories, useChannels } from "@repo/hooks";
import type { ChannelPatch } from "@repo/hooks/discord-import/bulk-visibility";
import {
  asNewChannel,
  isImportTarget,
  newChannelGroups,
  type ChannelChoice,
  type ExistingChannel,
  type MappingIssue,
} from "@repo/hooks/discord-import/mapping-issues";
import {
  NO_SIDEBAR_GROUPS,
  sidebarPreview,
  type SidebarGroups,
} from "@repo/hooks/discord-import/sidebar-groups";
import type { StagedChannel } from "@repo/hooks/discord-import/staged";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { MoreMenu } from "../../ui/menu";
import { Group, Row } from "../../ui/row";
import { SectionHeader } from "../../ui/section-header";
import { EmptyLine } from "../../ui/states";
import {
  KeepCategoriesRow,
  NeedsAttention,
  UnreadableSection,
} from "./channels-parts";
import { ChannelEditor, ChannelRow } from "./channels-row";
import { SidebarPreview } from "./sidebar-preview";
import {
  BulkRestrictPanel,
  BulkVisibilityPicker,
  useBulkVisibility,
  usePermissionSource,
  type PermissionSource,
  type ReadersOf,
} from "./channels-visibility";

export type { ChannelChoice } from "@repo/hooks/discord-import/mapping-issues";

const NO_CATEGORY = "No category";

interface Category {
  /** Tells channels in no category apart from a category named like that. */
  key: string;
  /** The Discord category; null for channels in none. */
  category: string | null;
  name: string;
  channels: StagedChannel[];
}

function sectionKey(category: string | null): string {
  return category === null ? "none" : `category:${category}`;
}

/** Discord categories, in the order discovery returned their channels. */
function byCategory(channels: StagedChannel[]): Category[] {
  const groups = new Map<string, Category>();
  for (const channel of channels) {
    const key = sectionKey(channel.category);
    const group = groups.get(key) ?? {
      key,
      category: channel.category,
      name: channel.category ?? NO_CATEGORY,
      channels: [],
    };
    group.channels.push(channel);
    groups.set(key, group);
  }
  return [...groups.values()];
}

const importingCount = (
  channels: readonly StagedChannel[],
  choices: Record<string, ChannelChoice>,
) =>
  channels.filter(
    (channel) => (choices[channel.channelId]?.action ?? "skip") !== "skip",
  ).length;

const asSkip = (current: ChannelChoice): ChannelChoice => ({
  ...current,
  action: "skip",
});

const plural = (count: number, word: string) =>
  `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;

/**
 * Where each Discord channel lands (Import from Discord's Channels step,
 * P3HDiscordChannels; the legacy look is `components/discord-import/`).
 *
 * Every readable channel starts at its `defaultChoice`, so a server with no
 * clashes needs no per-row clicks: a merge into the like-named Frapp channel
 * when it was public in Discord (#2856), else a new channel with its Discord
 * name. Like-named new channels with the same readers land in one channel,
 * which each row's editor says. What still needs a decision is listed in
 * Needs attention, the same list that greys Continue: a name clash, a merge
 * with no target, a shared name whose rows disagree about readers, or a
 * channel that was (or may have been) private with no visibility chosen. A
 * private channel starts "Same as Discord" (#2818) when the scan named its
 * readers, and needs attention only when none of them is mapped. A private
 * channel never merges by default: it would take the target's readers
 * (#2800).
 *
 * Each row opens an editor (a dialog) for where it goes, its new name, who
 * reads it and read-only; who reads it is also on the row itself.
 * "Keep Discord's categories" is off until the admin turns it on; then each
 * category says whether it is kept (`SidebarGroups`).
 */
export function ChannelMappingStep({
  channels,
  choices,
  onChange,
  issues,
  knowsPrivacy,
  readersOf = () => null,
  onRescan,
  rescanning = false,
  sidebarGroups = NO_SIDEBAR_GROUPS,
  onSidebarGroups,
}: {
  channels: StagedChannel[];
  choices: Record<string, ChannelChoice>;
  onChange: (next: Record<string, ChannelChoice>) => void;
  issues: MappingIssue[];
  /** False on the upload path: an export does not say what was private. */
  knowsPrivacy: boolean;
  /** Who "Same as Discord" resolves to; null where it is not on offer. */
  readersOf?: ReadersOf;
  /** Bot path: scan the server again, after the bot has been given access. */
  onRescan?: () => void;
  rescanning?: boolean;
  /** Which Discord categories become channel groups; no control without it. */
  sidebarGroups?: SidebarGroups;
  onSidebarGroups?: (next: SidebarGroups) => void;
}) {
  const existingChannels = useChannels();
  // The chapter's own groups: a kept category named like one joins it.
  const chapterGroups = useCategories();
  const source = usePermissionSource();

  const readable = useMemo(
    () => channels.filter((channel) => channel.readable !== false),
    [channels],
  );
  const unreadable = useMemo(
    () => channels.filter((channel) => channel.readable === false),
    [channels],
  );
  const categories = useMemo(() => byCategory(readable), [readable]);

  const issuesByChannel = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const issue of issues) {
      if (!issue.channelId) continue;
      map.set(issue.channelId, [
        ...(map.get(issue.channelId) ?? []),
        issue.message,
      ]);
    }
    return map;
  }, [issues]);

  // A category opens itself when it has something to fix; otherwise the
  // admin decides, so eighty channels stay scannable. Once open it stays
  // open until closed: closing on the answer that clears its last issue
  // would pull the row away mid-edit.
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const flagged = categories
    .filter((group) =>
      group.channels.some((channel) => issuesByChannel.has(channel.channelId)),
    )
    .map((group) => group.key);
  const [autoOpened, setAutoOpened] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  if (flagged.some((key) => !autoOpened.has(key))) {
    // Recorded during render, React's pattern for state derived from props.
    setAutoOpened(new Set([...autoOpened, ...flagged]));
  }
  const isOpen = (group: Category) =>
    opened[group.key] ??
    (autoOpened.has(group.key) || flagged.includes(group.key));

  // The channel whose editor is open.
  const [editing, setEditing] = useState<string | null>(null);

  function update(targets: StagedChannel[], patch: ChannelPatch) {
    const next = { ...choices };
    for (const channel of targets) {
      if (channel.readable === false) continue;
      next[channel.channelId] = patch(
        next[channel.channelId] ?? { action: "skip" },
        channel,
      );
    }
    onChange(next);
  }

  // A bulk answer settles the categories it covers: they go back to opening
  // only for what is still unresolved, so an answered export isn't left
  // fully expanded.
  function bulk(targets: StagedChannel[], patch: ChannelPatch) {
    update(targets, patch);
    const settled = new Set(
      targets.map((channel) => sectionKey(channel.category)),
    );
    setAutoOpened(
      (previous) => new Set([...previous].filter((key) => !settled.has(key))),
    );
  }

  function jump(channelId: string) {
    const group = categories.find((candidate) =>
      candidate.channels.some((channel) => channel.channelId === channelId),
    );
    if (group) setOpened((prev) => ({ ...prev, [group.key]: true }));
    setEditing(channelId);
  }

  const serverVisibility = useBulkVisibility(
    readable,
    choices,
    readersOf,
    (patch) => bulk(readable, patch),
  );
  const offersDiscord = readable.some((channel) => readersOf(channel));
  const { together } = useMemo(
    () => newChannelGroups(channels, choices, readersOf, sidebarGroups),
    [channels, choices, readersOf, sidebarGroups],
  );
  const preview = useMemo(
    () =>
      sidebarPreview(
        readable,
        choices,
        sidebarGroups,
        Array.isArray(chapterGroups.data)
          ? (chapterGroups.data as { name: string }[])
          : [],
      ),
    [readable, choices, sidebarGroups, chapterGroups.data],
  );

  if (channels.length === 0) {
    return (
      <EmptyLine>
        No channels were found. If you uploaded an export, check that it was
        exported in JSON format.
      </EmptyLine>
    );
  }

  const importing = importingCount(readable, choices);
  // A DM, group DM or the audit log is never somewhere to import into.
  const existingNames = (
    Array.isArray(existingChannels.data)
      ? (existingChannels.data as ExistingChannel[])
      : []
  ).filter(isImportTarget);

  const rowProps = (channel: StagedChannel) => ({
    channel,
    choice: choices[channel.channelId],
    problems: issuesByChannel.get(channel.channelId) ?? [],
    onPatch: (patch: Partial<ChannelChoice>) =>
      update([channel], (current) => ({ ...current, ...patch })),
    existingNames,
    readers: readersOf(channel),
    sharedBy: together.get(channel.channelId) ?? 0,
    source,
  });
  const edited = readable.find((channel) => channel.channelId === editing);

  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <p className="fr:m-0 fr:px-1 fr:text-label fr:text-text-muted">
        {knowsPrivacy
          ? "Each channel comes over as a new channel, or joins a public Frapp channel with the same name. Change only what you need to."
          : "An export doesn't say which channels were private, so choose who can read the new channels: all at once here, or per category."}
      </p>

      <section className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader
          title="From the server"
          count={[
            `${importing} to import`,
            `${readable.length - importing} skipped`,
            unreadable.length > 0
              ? `${unreadable.length} Frapp can't read`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          action={
            <div className="fr:flex fr:gap-2">
              <Button size="small" onClick={() => bulk(readable, asNewChannel)}>
                Import all as new
              </Button>
              <Button size="small" onClick={() => bulk(readable, asSkip)}>
                Skip all
              </Button>
            </div>
          }
        />
        <Group>
          <Row
            title="Who can read"
            trailing={
              <BulkVisibilityPicker
                label="Who can read every new channel"
                scope="every new channel"
                bulk={serverVisibility}
                offersDiscord={offersDiscord}
              />
            }
          />
          {onSidebarGroups ? (
            <KeepCategoriesRow
              keep={sidebarGroups.keep}
              onChange={(keep) => onSidebarGroups({ ...sidebarGroups, keep })}
              knowsOrder={knowsPrivacy}
            />
          ) : null}
        </Group>
      </section>
      <BulkRestrictPanel
        scope="every new channel"
        bulk={serverVisibility}
        source={source}
      />

      <SidebarPreview sections={preview} />

      <NeedsAttention issues={issues} onJump={jump} />

      {categories.map((group) => (
        <CategorySection
          key={group.key}
          group={group}
          open={isOpen(group)}
          onOpenChange={(open) =>
            setOpened((prev) => ({ ...prev, [group.key]: open }))
          }
          choices={choices}
          issuesByChannel={issuesByChannel}
          readersOf={readersOf}
          onBulk={(patch) => bulk(group.channels, patch)}
          source={source}
          keepAsGroup={
            onSidebarGroups && sidebarGroups.keep && group.category !== null
              ? {
                  checked: !sidebarGroups.dropped.has(group.category),
                  onToggle: () => {
                    const name = group.category as string;
                    const dropped = new Set(sidebarGroups.dropped);
                    if (dropped.has(name)) dropped.delete(name);
                    else dropped.add(name);
                    onSidebarGroups({ ...sidebarGroups, dropped });
                  },
                }
              : null
          }
        >
          {group.channels.map((channel) => (
            <ChannelRow
              key={channel.channelId}
              {...rowProps(channel)}
              onOpen={() => setEditing(channel.channelId)}
            />
          ))}
        </CategorySection>
      ))}

      {unreadable.length > 0 ? (
        <UnreadableSection
          channels={unreadable}
          onRescan={onRescan}
          rescanning={rescanning}
        />
      ) : null}

      {edited ? (
        <ChannelEditor
          key={edited.channelId}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
          {...rowProps(edited)}
        />
      ) : null}
    </div>
  );
}

/**
 * One Discord category: its header folds it and says what it holds, with
 * who reads its new channels, whether it is kept as a sidebar category, and
 * All new and Skip all in its menu.
 */
function CategorySection({
  group,
  open,
  onOpenChange,
  choices,
  issuesByChannel,
  readersOf,
  onBulk,
  source,
  keepAsGroup,
  children,
}: {
  group: Category;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  choices: Record<string, ChannelChoice>;
  issuesByChannel: ReadonlyMap<string, string[]>;
  readersOf: ReadersOf;
  onBulk: (patch: ChannelPatch) => void;
  source: PermissionSource;
  /** Whether this category becomes a group; null when that isn't asked. */
  keepAsGroup: { checked: boolean; onToggle: () => void } | null;
  children: ReactNode;
}) {
  const visibility = useBulkVisibility(
    group.channels,
    choices,
    readersOf,
    onBulk,
  );
  const importing = importingCount(group.channels, choices);
  const flagged = group.channels.filter((channel) =>
    issuesByChannel.has(channel.channelId),
  ).length;
  const privateCount = group.channels.filter(
    (channel) => channel.privateInDiscord === true,
  ).length;
  // Threads never get a row: they follow their channel, so the category
  // counts them (bot path only).
  const threads = group.channels.reduce(
    (sum, channel) => sum + (channel.threads ?? 0),
    0,
  );
  const count = [
    plural(group.channels.length, "channel"),
    threads > 0 ? plural(threads, "thread") : null,
    `${importing} to import`,
    privateCount > 0 ? `${privateCount} private in Discord` : null,
    flagged > 0 ? `${flagged} need attention` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader
        title={group.name}
        count={count}
        folded={!open}
        onFoldedChange={(folded) => onOpenChange(!folded)}
        action={
          <div className="fr:flex fr:items-center fr:gap-2">
            {keepAsGroup ? (
              <Checkbox
                checked={keepAsGroup.checked}
                onCheckedChange={keepAsGroup.onToggle}
              >
                <span className="fr:sr-only">
                  Keep {group.name} as a category
                </span>
                <span aria-hidden="true" className="fr:text-label">
                  Keep category
                </span>
              </Checkbox>
            ) : null}
            <BulkVisibilityPicker
              label={`Who can read the new channels in ${group.name}`}
              scope={`the new channels in ${group.name}`}
              bulk={visibility}
              offersDiscord={group.channels.some((channel) =>
                readersOf(channel),
              )}
              size="chip"
            />
            <MoreMenu
              label={`More for ${group.name}`}
              size="small"
              entries={[
                {
                  label: "All new",
                  icon: <S.plus />,
                  onSelect: () => onBulk(asNewChannel),
                },
                {
                  label: "Skip all",
                  icon: <S.block />,
                  onSelect: () => onBulk(asSkip),
                },
              ]}
            />
          </div>
        }
      />
      <BulkRestrictPanel
        scope={`every new channel in ${group.name}`}
        bulk={visibility}
        source={source}
      />
      {open ? <Group>{children}</Group> : null}
    </section>
  );
}
