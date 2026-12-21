import { useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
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
import { ColorDot } from "../settings/roles-parts";
import { color, space, text } from "../theme";
import { Beside, openBeside, type Box } from "../ui/beside";
import { IconButton } from "../ui/button";
import { Chip } from "../ui/chip";
import { Face } from "../ui/face";
import { LinkButton } from "../ui/section-header";

/**
 * Who can see a channel, or post in it, as pills in each role's own colour
 * or a member's face, on the phone (#7833, #8451), as web's `RolePills`:
 * everyone reads them; whoever may manage channels gets an X on each and a +
 * after them, which opens the shared `WhoFinder` in place via `Beside`
 * (never a Sheet).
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
    <View style={styles.wrap}>
      <View style={styles.pills}>
        {everyone ? (
          <Text style={styles.everyone}>
            {CHANNEL_ACCESS_MODE_LABELS[question].everyone}
          </Text>
        ) : (
          <>
            {shown.map((pill) => (
              <Chip
                key={pill.entry}
                label={pill.name}
                tint={roleColorOrNull(pill.color)}
                lead={
                  pill.kind === "user" && pill.userId ? (
                    <UserPillFace userId={pill.userId} name={pill.name} />
                  ) : (
                    <ColorDot hex={pill.color} />
                  )
                }
                onRemove={
                  onChange && pills.length > 1 && !disabled
                    ? () => onChange(withoutAccessEntry(list ?? [], pill.entry))
                    : undefined
                }
                removeLabel={CHANNEL_EDIT_WORDS.remove(pill.name)}
              />
            ))}
            {hiddenCount > 0 ? (
              <LinkButton
                size="meta"
                label={CHANNEL_EDIT_WORDS.moreCount(hiddenCount)}
                onPress={() => setExpanded(true)}
              />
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
      </View>
      {summary ? <Text style={styles.summary}>{summary}</Text> : null}
    </View>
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
  const plus = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  const label = CHANNEL_EDIT_WORDS.addTo(question);

  return (
    <>
      <View ref={plus} collapsable={false}>
        <IconButton
          track="role-pills: add to"
          symbol="plus"
          size="base"
          label={label}
          held={at !== null}
          onPress={() => {
            if (!disabled) openBeside(plus.current, setAt);
          }}
        />
      </View>
      <Beside wide at={at} label={label} onClose={() => setAt(null)}>
        <WhoFinder
          label={label}
          choices={choices}
          loading={loading}
          words={words}
          everyone={{
            label: CHANNEL_EDIT_WORDS.openToEveryone[question],
            on: list === null,
            onToggle: (on) => {
              if (on && list !== null) onChange(null);
            },
          }}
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
        />
      </Beside>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    gap: space[1.5],
  },
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[1.5],
  },
  everyone: { ...text("label"), color: color.text },
  summary: { ...text("meta"), color: color.textMuted },
});
