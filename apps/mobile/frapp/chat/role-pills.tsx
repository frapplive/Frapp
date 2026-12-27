import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  CHANNEL_EDIT_WORDS,
  useChannelAccessFinder,
  useMemberDisplayNames,
  withoutAccessEntry,
  type ChannelAccessPill,
} from "@repo/hooks";
import {
  CHANNEL_ACCESS_MODE_LABELS,
  type ChannelAccessOption,
  type ChannelAccessQuestion,
} from "@repo/hooks/channel-access";
import { roleColorOrNull } from "@repo/validation";
import { WhoFinder } from "../calendar/who-finder";
import { ColorDot } from "../settings/roles-parts";
import { color, space, text } from "@repo/theme/phone";
import { Popover, openBeside, type Box } from "@repo/ui/phone/popover";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Chip } from "@repo/ui/phone/chip";
import { Face } from "@repo/ui/phone/face";
import { LinkButton } from "@repo/ui/phone/link-button";
import {
  Skeleton,
  SkeletonControl,
  SkeletonWords,
} from "@repo/ui/phone/skeleton";

/**
 * Who can see a channel, or post in it, as pills in each role's own colour
 * or a member's face, on the phone (#7833, #8451), as web's `RolePills`:
 * everyone reads them; whoever may manage channels gets an X on each and a +
 * after them, which opens the shared `WhoFinder` in place via `Popover`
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
  coming = false,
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
  /** The names aren't read yet: a bar stands where each pill will. */
  coming?: boolean;
}) {
  const plus = useRef<View>(null);
  const [at, setAt] = useState<Box | null>(null);
  const list = everyone ? null : pills.map((pill) => pill.entry);
  const finder = useChannelAccessFinder(list, options, {
    question,
    allowPeople,
    onChange,
    disabled,
  });
  const { shown, hiddenCount, expand } = finder.fold(pills);
  const label = CHANNEL_EDIT_WORDS.addTo(question);

  return (
    <View style={styles.wrap}>
      <View style={[styles.pills, everyone && styles.oneLine]}>
        {everyone ? (
          <Text style={styles.everyone}>
            {CHANNEL_ACCESS_MODE_LABELS[question].everyone}
          </Text>
        ) : coming ? (
          <Skeleton label={CHANNEL_EDIT_WORDS.accessLoading(question)}>
            <View style={styles.pills}>
              {shown.map((pill) => (
                <SkeletonControl key={pill.entry} size="chip" width="pill" />
              ))}
            </View>
          </Skeleton>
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
                // Still a pill while its cross is away: one is being saved,
                // or it is the last.
                fixed={onChange !== undefined}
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
                track="role-pills: show more"
                size="meta"
                label={CHANNEL_EDIT_WORDS.moreCount(hiddenCount)}
                onPress={expand}
              />
            ) : null}
          </>
        )}
        {onChange ? (
          <>
            <View ref={plus} collapsable={false}>
              <IconButton
                track="role-pills: add to"
                symbol="plus"
                size="small"
                label={label}
                held={at !== null}
                onPress={() => {
                  if (!disabled) openBeside(plus.current, setAt);
                }}
              />
            </View>
            <Popover wide at={at} label={label} onClose={() => setAt(null)}>
              <WhoFinder
                label={label}
                choices={finder.choices}
                loading={finder.loading}
                disabled={disabled}
                words={finder.words}
                everyone={finder.everyone}
                picked={finder.picked}
                onToggle={finder.toggle}
              />
            </Popover>
          </>
        ) : null}
      </View>
      {summary && coming && !(everyone && question === "post") ? (
        <View>
          <SkeletonWords size="meta" width="full" />
          <SkeletonWords size="meta" />
        </View>
      ) : summary ? (
        <Text style={styles.summary}>{summary}</Text>
      ) : null}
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
  // The + stays beside the words, however long they are.
  oneLine: { flexWrap: "nowrap" },
  everyone: { flexShrink: 1, ...text("label"), color: color.text },
  summary: { ...text("meta"), color: color.textMuted },
});
