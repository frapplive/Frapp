"use client";

import { useMemo, useState } from "react";
import {
  CHANNEL_EDIT_WORDS,
  CHANNEL_PILLS_COLLAPSED_SHOW,
  CHANNEL_PILLS_COLLAPSE_OVER,
  channelChoiceEntry,
  channelWhoChoices,
  memberLabel,
  toggleChannelAccessChoice,
  useMemberDisplayNames,
  useMembers,
  withoutAccessEntry,
  type ChannelAccessPerson,
  type ChannelAccessPill,
} from "@repo/hooks";
import {
  CHANNEL_ACCESS_MODE_LABELS,
  type ChannelAccessOption,
  type ChannelAccessQuestion,
} from "@repo/hooks/channel-access";
import { useWhoLooks } from "@repo/hooks/event-who-choices";
import { TASK_WHO_FINDER_WORDS } from "@repo/hooks/task-who-finder";
import { roleColorOrNull } from "@repo/validation";
import { WhoFinder } from "../calendar/who-finder";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { IconButton } from "../ui/icon-button";
import { LinkButton } from "../ui/section-header";
import { S } from "../ui/symbol";

/**
 * Who can see a channel, or post in it, as pills in each role's own colour
 * or a member's face (#7833, #8451). Everyone reads them; whoever may manage
 * channels gets an X on each and a + after them, which opens the shared
 * `WhoFinder` (tiers, roles, pledge classes, and chapter people unless
 * `allowPeople={false}`, as on a category).
 *
 * The last pill has no X: the API refuses an empty list, so "Open to
 * everyone", the finder's first row, is how a channel opens up again.
 */
export function RolePills({
  question,
  pills,
  options,
  everyone,
  onChange,
  disabled = false,
  allowPeople = true,
  summary,
}: {
  question: ChannelAccessQuestion;
  pills: readonly ChannelAccessPill[];
  /** What the + offers; unused without `onChange`. */
  options: readonly ChannelAccessOption[];
  /** The list is `null`: everyone (who can see it). */
  everyone: boolean;
  /** Changes the list, `null` for everyone. Without it the pills only read. */
  onChange?: (list: string[] | null) => void;
  disabled?: boolean;
  /** Whether the finder offers individual chapter members (false for categories). */
  allowPeople?: boolean;
  /** Reach summary line rendered under the pills for editors. */
  summary?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const list = everyone ? null : pills.map((pill) => pill.entry);
  const collapses = pills.length > CHANNEL_PILLS_COLLAPSE_OVER && !expanded;
  const shown = collapses
    ? pills.slice(0, CHANNEL_PILLS_COLLAPSED_SHOW)
    : pills;
  const hiddenCount = pills.length - shown.length;

  return (
    <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-1.5">
      <div className="fr:flex fr:min-w-0 fr:flex-wrap fr:items-center fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5">
        {everyone ? (
          <span className="fr:text-label fr:text-text">
            {CHANNEL_ACCESS_MODE_LABELS[question].everyone}
          </span>
        ) : (
          <>
            {shown.map((pill) => (
              <RolePill
                key={pill.entry}
                pill={pill}
                onRemove={
                  onChange && pills.length > 1 && !disabled
                    ? () => onChange(withoutAccessEntry(list ?? [], pill.entry))
                    : undefined
                }
              />
            ))}
            {hiddenCount > 0 ? (
              <LinkButton size="meta" onClick={() => setExpanded(true)}>
                {CHANNEL_EDIT_WORDS.moreCount(hiddenCount)}
              </LinkButton>
            ) : null}
          </>
        )}
        {onChange ? (
          allowPeople ? (
            <ChannelAccessPeopleFinder
              question={question}
              list={list}
              options={options}
              disabled={disabled}
              onChange={onChange}
            />
          ) : (
            <ChannelAccessSetsFinder
              question={question}
              list={list}
              options={options}
              disabled={disabled}
              onChange={onChange}
            />
          )
        ) : null}
      </div>
      {summary ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{summary}</p>
      ) : null}
    </div>
  );
}

function UserPillFace({ userId, name }: { userId: string; name: string }) {
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  return (
    <Face
      size="tiny"
      name={name}
      src={avatarFor(userId)}
      tint={avatarTintFor(userId)}
    />
  );
}

/** One tier, role, pledge class, or person as a chip. */
function RolePill({
  pill,
  onRemove,
}: {
  pill: ChannelAccessPill;
  onRemove?: () => void;
}) {
  const paint = roleColorOrNull(pill.color);
  const lead =
    pill.kind === "user" && pill.userId ? (
      <UserPillFace userId={pill.userId} name={pill.name} />
    ) : (
      <span
        aria-hidden="true"
        className={cn(
          "fr:block fr:size-dot fr:shrink-0 fr:rounded-full",
          paint ? null : "fr:border fr:border-line",
        )}
        style={paint ? { backgroundColor: paint } : undefined}
      />
    );
  return (
    <Chip
      tint={paint}
      lead={lead}
      onRemove={onRemove}
      removeLabel={CHANNEL_EDIT_WORDS.remove(pill.name)}
      className="fr:max-w-full"
    >
      <span className="fr:truncate">{pill.name}</span>
    </Chip>
  );
}

const CATEGORY_FINDER_WORDS = {
  search: "Find a tier, role or pledge class",
  none: TASK_WHO_FINDER_WORDS.none,
};

function ChannelAccessSetsFinder({
  question,
  list,
  options,
  disabled,
  onChange,
}: {
  question: ChannelAccessQuestion;
  list: readonly string[] | null;
  options: readonly ChannelAccessOption[];
  disabled: boolean;
  onChange: (next: string[] | null) => void;
}) {
  const choices = useMemo(
    () => channelWhoChoices(options, [], { allowPeople: false }),
    [options],
  );
  return (
    <ChannelAccessFinderView
      question={question}
      list={list}
      choices={choices}
      loading={false}
      disabled={disabled}
      words={CATEGORY_FINDER_WORDS}
      onChange={onChange}
    />
  );
}

function ChannelAccessPeopleFinder({
  question,
  list,
  options,
  disabled,
  onChange,
}: {
  question: ChannelAccessQuestion;
  list: readonly string[] | null;
  options: readonly ChannelAccessOption[];
  disabled: boolean;
  onChange: (next: string[] | null) => void;
}) {
  const membersQuery = useMembers();
  const lookOf = useWhoLooks();
  const people = useMemo<ChannelAccessPerson[]>(() => {
    if (!Array.isArray(membersQuery.data)) return [];
    const seen = new Set<string>();
    const rows: ChannelAccessPerson[] = [];
    for (const member of membersQuery.data as {
      user_id?: string | null;
      display_name?: string | null;
    }[]) {
      const userId = member.user_id;
      if (!userId || seen.has(userId)) continue;
      seen.add(userId);
      rows.push({
        userId,
        name: memberLabel(member.display_name, userId),
        look: lookOf(userId),
      });
    }
    return rows;
  }, [membersQuery.data, lookOf]);

  const choices = useMemo(
    () => channelWhoChoices(options, people, { allowPeople: true }),
    [options, people],
  );
  return (
    <ChannelAccessFinderView
      question={question}
      list={list}
      choices={choices}
      loading={membersQuery.isLoading}
      disabled={disabled}
      words={TASK_WHO_FINDER_WORDS}
      onChange={onChange}
    />
  );
}

function ChannelAccessFinderView({
  question,
  list,
  choices,
  loading,
  disabled,
  words,
  onChange,
}: {
  question: ChannelAccessQuestion;
  list: readonly string[] | null;
  choices: ReturnType<typeof channelWhoChoices>;
  loading: boolean;
  disabled: boolean;
  words: { search: string; none: string };
  onChange: (next: string[] | null) => void;
}) {
  const label = CHANNEL_EDIT_WORDS.addTo(question);

  return (
    <WhoFinder
      label={label}
      align="start"
      choices={choices}
      loading={loading}
      picked={(choice) =>
        list !== null && list.includes(channelChoiceEntry(choice))
      }
      onToggle={(choice) => {
        const next = toggleChannelAccessChoice(list, choice);
        if (
          list !== null &&
          next.length === list.length &&
          next.every((entry, idx) => entry === list[idx])
        ) {
          return;
        }
        onChange(next);
      }}
      words={words}
      everyone={{
        label: CHANNEL_EDIT_WORDS.openToEveryone[question],
        on: list === null,
        onToggle: (on) => {
          if (on && list !== null) onChange(null);
        },
      }}
      trigger={
        <IconButton
          track="role-pills: label"
          size="small"
          label={label}
          disabled={disabled}
        >
          <S.plus aria-hidden="true" />
        </IconButton>
      }
    />
  );
}
