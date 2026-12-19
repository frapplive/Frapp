"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useChannels } from "@repo/hooks";
import {
  isImportTarget,
  type ChannelChoice,
  type ExistingChannel,
} from "@repo/hooks/discord-import/mapping-issues";
import {
  CUTOFF_PRESETS,
  cutoffHint,
  importingMeta,
  importingRow,
  REVIEW_WORDS as WORDS,
  reviewIntro,
  reviewSummary,
  reviewTitles,
  type CutoffPreset,
} from "@repo/hooks/discord-import/review-summary";
import type {
  RoleChoice,
  SameAsDiscordReaders,
} from "@repo/hooks/discord-import/role-matching";
import type {
  ImportSource,
  StagedChannel,
  StagedExport,
  StagedRole,
} from "@repo/hooks/discord-import/staged";
import { localIsoDate, parseBareDateLocalMidnight } from "@repo/formatting";
import { Chip } from "../../ui/chip";
import { DateField } from "../../ui/date-field";
import { Picker } from "../../ui/picker";
import { Group, Row } from "../../ui/row";
import { LinkButton, SectionHeader } from "../../ui/section-header";
import { S } from "../../ui/symbol";

export {
  discordCreatedAt,
  presetCutoff,
  type CutoffPreset,
} from "@repo/hooks/discord-import/review-summary";

const LINE_CLASS = "fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted";

/** Channels the importing list shows before "Show all". */
const IMPORTING_LIMIT = 12;
/** Names a chip list shows before "Show all". */
const CHIP_LIMIT = 24;

/**
 * The Discord import's last step: what comes over, counted, before Start.
 * The new look of `components/discord-import/review-step.tsx`; the counting
 * is `@repo/hooks/discord-import/review-summary`, which both read.
 */
export function ReviewStep({
  staged,
  serverName = null,
  source,
  channelChoices,
  roles,
  roleChoices,
  readersOf,
  messagesSince = "",
  onMessagesSinceChange,
  messagesSinceProblem = null,
  cutoffPreset = "all",
  onCutoffPresetChange,
  serverCreatedAt = null,
  sidebarGroups = [],
}: {
  staged: StagedExport;
  /** The Discord server's name, when known. */
  serverName?: string | null;
  source: ImportSource;
  channelChoices: Record<string, ChannelChoice>;
  roles: StagedRole[];
  roleChoices: Record<string, RoleChoice>;
  readersOf: (channel: StagedChannel) => SameAsDiscordReaders | null;
  /**
   * Bot path: the date cutoff (#2858), `YYYY-MM-DD` or empty for all
   * history.
   */
  messagesSince?: string;
  onMessagesSinceChange?: (value: string) => void;
  /** Why the chosen date can't be used, or null. */
  messagesSinceProblem?: string | null;
  /** Which of the cutoff's choices is picked. */
  cutoffPreset?: CutoffPreset;
  onCutoffPresetChange?: (preset: CutoffPreset) => void;
  /** When the connected Discord server was made, for the cutoff's hint. */
  serverCreatedAt?: Date | null;
  /** The channel groups the import puts new channels into, if any. */
  sidebarGroups?: string[];
}) {
  // Null while no whole date is chosen; the problem line covers it.
  const cutoffDay = messagesSince
    ? parseBareDateLocalMidnight(messagesSince)
    : null;
  const { importing, skipped, unreadable, readOnlyNames, created, readers } =
    reviewSummary(staged, channelChoices, roles, roleChoices, readersOf);
  const existingChannels = useChannels();
  // Merge targets by id, to name them; a DM is never one (`isImportTarget`).
  const existingNames = useMemo(() => {
    const data: unknown = existingChannels.data;
    const list = Array.isArray(data) ? (data as ExistingChannel[]) : [];
    return new Map(
      list.filter(isImportTarget).map((channel) => [channel.id, channel.name]),
    );
  }, [existingChannels.data]);

  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <p className={LINE_CLASS}>{reviewIntro(source, serverName, staged)}</p>

      {/*
        First, because it decides how much the import reads at all (#2858),
        and a date at the bottom of the step was easy to miss.
      */}
      {source === "bot" && onMessagesSinceChange && onCutoffPresetChange ? (
        <section className="fr:flex fr:flex-col fr:gap-1">
          <Group>
            <Row
              title={WORDS.cutoffTitle}
              meta={WORDS.cutoffLine}
              wrap
              trailing={
                <Picker
                  label={WORDS.cutoffTitle}
                  value={cutoffPreset}
                  align="end"
                  options={CUTOFF_PRESETS.map((option) => ({
                    value: option.key,
                    label: option.label,
                  }))}
                  onChange={onCutoffPresetChange}
                />
              }
            />
            {cutoffPreset === "date" ? (
              <Row
                title={WORDS.since}
                trailing={
                  <DateField
                    label={WORDS.since}
                    placeholder={WORDS.sinceExample}
                    max={localIsoDate(new Date())}
                    value={messagesSince || null}
                    onChange={onMessagesSinceChange}
                  />
                }
              />
            ) : null}
          </Group>
          <p
            aria-live="polite"
            className={
              messagesSinceProblem
                ? "fr:m-0 fr:px-1 fr:text-meta fr:text-bad"
                : LINE_CLASS
            }
          >
            {messagesSinceProblem ?? cutoffHint(serverCreatedAt, cutoffDay)}
          </p>
        </section>
      ) : null}

      <SummarySection
        title={reviewTitles.importing(importing.length)}
        meta={importingMeta(importing, channelChoices)}
        defaultOpen
      >
        <ShowMore
          items={importing}
          limit={IMPORTING_LIMIT}
          noun="channels"
          list={(shown) => (
            <Group>
              {shown.map((channel) => (
                <ImportingRow
                  key={channel.channelId}
                  channel={channel}
                  choice={channelChoices[channel.channelId]}
                  existingNames={existingNames}
                />
              ))}
            </Group>
          )}
        />
      </SummarySection>

      {skipped.length > 0 ? (
        <SummarySection
          title={reviewTitles.skipping(skipped.length)}
          meta={
            unreadable > 0 ? reviewTitles.unreadable(unreadable) : undefined
          }
        >
          <ChipList
            names={skipped.map((channel) => `#${channel.channelName}`)}
          />
        </SummarySection>
      ) : null}

      {sidebarGroups.length > 0 ? (
        <SummarySection
          title={reviewTitles.sidebar(sidebarGroups.length)}
          meta={WORDS.sidebarMeta}
        >
          <ChipList names={sidebarGroups} />
        </SummarySection>
      ) : null}

      {readOnlyNames.length > 0 ? (
        <SummarySection
          title={reviewTitles.readOnly(readOnlyNames.length)}
          meta={WORDS.readOnlyMeta}
        >
          <ChipList names={readOnlyNames} />
        </SummarySection>
      ) : null}

      {created.length > 0 ? (
        <SummarySection
          title={reviewTitles.created(created.length)}
          meta={WORDS.createdMeta}
        >
          <ChipList names={created} />
        </SummarySection>
      ) : null}

      {readers.length > 0 ? (
        <SummarySection
          title={reviewTitles.readers(readers.length)}
          meta={WORDS.readersMeta}
        >
          <ChipList names={readers} />
        </SummarySection>
      ) : null}

      <p className={LINE_CLASS}>{WORDS.closing}</p>
    </div>
  );
}

/**
 * One imported channel: its Frapp name with a lock when not everyone can read
 * it, and a note only where it differs from what the step started with.
 */
function ImportingRow({
  channel,
  choice,
  existingNames,
}: {
  channel: StagedChannel;
  choice: ChannelChoice | undefined;
  existingNames: ReadonlyMap<string, string>;
}) {
  const { name, locked, note } = importingRow(channel, choice, existingNames);
  return (
    <Row
      size="compact"
      lead={
        locked ? (
          <S.lock
            role="img"
            aria-label="Private"
            className="fr:size-icon-small fr:text-text-faint"
          />
        ) : (
          <S.channel
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-faint"
          />
        )
      }
      title={name}
      trailing={
        note ? (
          <span className="fr:text-meta fr:text-text-muted">{note}</span>
        ) : undefined
      }
    />
  );
}

/**
 * A foldable section of the summary: the count in its header, the list on
 * tap. The words after the title say what differs, or what it means.
 */
function SummarySection({
  title,
  meta,
  defaultOpen = false,
  children,
}: {
  title: string;
  meta?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader
        title={title}
        folded={!open}
        onFoldedChange={(folded) => setOpen(!folded)}
      />
      {meta ? <p className={LINE_CLASS}>{meta}</p> : null}
      {open ? <div className="fr:pt-1">{children}</div> : null}
    </section>
  );
}

/** The first `limit` items, and a link for the rest. */
function ShowMore<T>({
  items,
  limit,
  noun,
  list,
}: {
  items: T[];
  limit: number;
  /** Said after "Show all N", if anything. */
  noun?: string;
  list: (shown: T[]) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, limit);
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      {list(shown)}
      {items.length > limit ? (
        <LinkButton
          track="review-step: name"
          size="meta"
          className="fr:self-start fr:px-1"
          onClick={() => setAll(!all)}
        >
          {all
            ? "Show fewer"
            : `Show all ${items.length}${noun ? ` ${noun}` : ""}`}
        </LinkButton>
      ) : null}
    </div>
  );
}

function ChipList({ names }: { names: string[] }) {
  return (
    <ShowMore
      items={names}
      limit={CHIP_LIMIT}
      list={(shown) => (
        <ul className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5 fr:p-0">
          {shown.map((name, index) => (
            // Discord allows one name in two categories (#general twice).
            <li key={`${index}:${name}`}>
              <Chip>{name}</Chip>
            </li>
          ))}
        </ul>
      )}
    />
  );
}
