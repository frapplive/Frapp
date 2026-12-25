import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  recordMentionFact,
  taskMentionFacts,
  useNowDate,
  useRecordMentionsOn,
  type TaskMentionOption,
} from "@repo/hooks";
import {
  ASK_COPY,
  COMPOSER_WORDS,
  mentionRoleHint,
  peopleCountLabel,
  reservedMentionName,
  roleColorOrNull,
} from "@repo/validation";
import { FrappIntelligenceMark } from "../ask/wordmark";
import { color, size, text } from "@repo/theme/phone";
import { Face } from "../ui/face";
import { menuParts } from "../ui/menu";
import { Symbol, type SymbolName } from "../ui/symbol";
import {
  isRecordRow,
  mentionRowKey,
  type ComposerMentions,
  type MentionRow,
} from "./use-mention-list";

/**
 * The `@` and `+` list on the phone (#6996, R6Composer's rows), floating
 * just above the composer's bar at its width, as web's floats over its
 * field: each person's face, name and title, a line, then each role's
 * symbol, name and how many it reaches; or the events, tasks and documents
 * `+` links, each with its symbol and its quiet fact. It is drawn on the
 * menu's own surface and rows (`menuParts`), as web's list is drawn with its
 * menu's, so it reads as the plus's twin.
 *
 * A tap picks. The keyboard stays up: the first tap picks rather than only
 * dismissing it (`keyboardShouldPersistTaps`). Unlike web's it is capped
 * at the picker's height (`size.pickerList`), about six of its rows, so it
 * stays clear of the keyboard on a small phone; a full list of eight scrolls,
 * its seventh row half shown to say so.
 */
export function MentionList({
  rows,
  mentions,
  onPick,
}: {
  rows: readonly MentionRow[];
  /** Who `@` offers; without them only what `+` links is listed. */
  mentions: ComposerMentions | null | undefined;
  onPick: (row: MentionRow) => void;
}) {
  // The `+` list is named for the kinds the chapter has on.
  const on = useRecordMentionsOn();
  const linkKinds = (["event", "task", "document"] as const).filter(
    (kind) => on[`${kind}s`],
  );
  const label =
    rows[0] && isRecordRow(rows[0])
      ? COMPOSER_WORDS.linkList(linkKinds)
      : COMPOSER_WORDS.mentionList;
  return (
    <View
      testID="mention-list"
      accessibilityRole="list"
      accessibilityLabel={label}
      style={[menuParts.surface, styles.list]}
    >
      <ScrollView keyboardShouldPersistTaps="always" bounces={false}>
        {rows.map((row, index) => {
          const after = rows[index - 1];
          // The line between the people and the roles (R6Composer).
          const divide =
            row.kind === "role" && after !== undefined && after.kind !== "role";
          return (
            <View key={mentionRowKey(row)}>
              {divide ? <View style={menuParts.line} /> : null}
              <Pressable
                testID={`mention-row-${mentionRowKey(row)}`}
                accessibilityRole="button"
                accessibilityLabel={
                  row.kind === "ask"
                    ? `${row.label}, ${ASK_COPY.mention_hint}`
                    : undefined
                }
                onPress={() => onPick(row)}
                style={({ pressed }) => [
                  menuParts.row,
                  pressed && menuParts.rowHeld,
                ]}
              >
                <RowBody row={row} mentions={mentions} />
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

function RowBody({
  row,
  mentions,
}: {
  row: MentionRow;
  mentions: ComposerMentions | null | undefined;
}) {
  const now = useNowDate();
  if (row.kind === "task") return <TaskRowBody task={row.task} now={now} />;
  if (row.kind === "event") {
    return (
      <Line
        symbol="event"
        name={row.event.name}
        trailing={recordMentionFact("event", row.event.start_time, now)}
      />
    );
  }
  if (row.kind === "document") {
    return (
      <Line
        symbol="document"
        name={row.document.title}
        trailing={recordMentionFact("document", null, now)}
      />
    );
  }
  if (row.kind === "ask") {
    // Its own mark, so the first row reads as Frapp Intelligence at a glance,
    // and what picking it does said before it is picked (#7370).
    return (
      <>
        <View style={styles.askMark} testID="mention-ask">
          <FrappIntelligenceMark size="body" />
        </View>
        <Trailing words={ASK_COPY.mention_hint} />
      </>
    );
  }
  if (!mentions) return null;
  if (row.kind === "member") {
    const { member } = row;
    return (
      <>
        <Face
          name={member.display_name}
          src={member.avatar_url ?? mentions.avatarFor(member.user_id)}
          tint={mentions.avatarTintFor(member.user_id)}
          size="small"
        />
        <Name words={member.display_name} />
        <Trailing words={mentions.titleOf(member.user_id)} />
      </>
    );
  }
  if (row.kind === "role") {
    const { role } = row;
    // How many it reaches; `@everyone` and `@here` say who instead, as does
    // a role from an API that sends no count.
    const reach =
      reservedMentionName(role.name) === null &&
      typeof role.member_count === "number"
        ? peopleCountLabel(role.member_count)
        : mentionRoleHint(role.name, role.kind, role.group_kind);
    // The role's colour by its chip's rule (#7614), so the row and the
    // chip it writes agree; the name says which role either way.
    return (
      <Line
        symbol="people"
        name={role.name}
        trailing={reach}
        tint={roleColorOrNull(role.color) ?? undefined}
      />
    );
  }
  return null;
}

/**
 * A task the `+` list offers: the plus's Task symbol, the title (muted once
 * done), then who has it and its due or "Done" (`taskMentionFacts`), the due
 * in the bad colour once overdue, as web's row and the task pill say it.
 */
function TaskRowBody({ task, now }: { task: TaskMentionOption; now: Date }) {
  const facts = taskMentionFacts(task, now);
  return (
    <>
      <Glyph name="task" />
      <Name words={task.title} muted={task.done} />
      {facts.length > 0 ? (
        <Text style={styles.trailing} numberOfLines={1}>
          {facts.map((fact, index) => (
            <Text
              key={fact.text}
              style={fact.overdue ? styles.overdue : undefined}
            >
              {index > 0 ? " · " : ""}
              {fact.text}
            </Text>
          ))}
        </Text>
      ) : null}
    </>
  );
}

function Line({
  symbol,
  name,
  trailing,
  tint,
}: {
  symbol: SymbolName;
  name: string;
  trailing: string | null;
  /** The symbol's colour, where it wears one: a role's. */
  tint?: string;
}) {
  return (
    <>
      <Glyph name={symbol} tint={tint} />
      <Name words={name} />
      <Trailing words={trailing} />
    </>
  );
}

/** A row's symbol, in a face's square so names line up under people's. */
function Glyph({ name, tint }: { name: SymbolName; tint?: string }) {
  return (
    <View style={styles.glyph}>
      <Symbol name={name} size="small" tint={tint ?? color.textMuted} />
    </View>
  );
}

function Name({ words, muted = false }: { words: string; muted?: boolean }) {
  return (
    <Text style={[styles.name, muted && styles.muted]} numberOfLines={1}>
      {words}
    </Text>
  );
}

/** The quiet words at a row's end: a title, a reach, a day. */
function Trailing({ words }: { words: string | null }) {
  if (!words) return null;
  return (
    <Text style={styles.trailing} numberOfLines={1}>
      {words}
    </Text>
  );
}

const styles = StyleSheet.create({
  list: { maxHeight: size.pickerList },
  glyph: {
    width: size.faceSmall,
    height: size.faceSmall,
    alignItems: "center",
    justifyContent: "center",
  },
  askMark: { flex: 1, flexDirection: "row" },
  name: { flex: 1, ...text("body", "medium"), color: color.text },
  muted: { color: color.textMuted },
  trailing: {
    maxWidth: "50%",
    flexShrink: 0,
    ...text("small"),
    color: color.textFaint,
  },
  overdue: { color: color.bad },
});
