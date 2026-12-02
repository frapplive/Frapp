import { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  useCurrentChapter,
  useTaskMentionOptions,
  taskMentionFacts,
  type TaskMentionOption,
} from "@repo/hooks";
import { isModuleEnabled, TASK_MENTION_NO_MATCH } from "@repo/validation";
import type { SignetTokens } from "@repo/theme/signet";
import { CheckGlyph } from "@/components/tasks/task-glyphs";
import { useFrappTheme } from "@/lib/theme";
import { taskCheckboxStyles } from "@/components/tasks/task-row";
import { createMentionListStyles, MENTION_AVATAR_SIZE } from "./mention-picker";

/**
 * Whether the composer's `+` offers tasks: the chapter has Tasks on. Off
 * until the chapter is read, so `+` never opens a list that then vanishes.
 */
export function useTaskMentionsOn(): boolean {
  const chapter = useCurrentChapter();
  return (
    chapter.data !== undefined &&
    isModuleEnabled(chapter.data?.enabled_modules, "tasks")
  );
}

/**
 * The `+` list (#6485, `spec/behavior/chat/README.md` § Mentioning a task):
 * the tasks the member can see whose title holds what follows the `+`, open
 * ones first (`useTaskMentionOptions`, shared with web). It draws where the
 * `@` list does, in that list's look, so the two read as one control, as
 * Linear's `#` and GitHub's `#` issue pickers sit where their `@` does.
 *
 * Each row has web's row's parts (#6509), each in this app's own look: the
 * phone task row's checkbox, small (empty while open, the raised fill and the
 * check once done; web draws its own task row's round mark), the title
 * (muted once done), then
 * the quiet facts both apps read from `taskMentionFacts`, who has it
 * and its due ("Due Friday", red once overdue) or Done. Who has it tells two
 * copies of a group task apart. Mounted only while a `+` query is open, so
 * nothing is read until the member asks.
 */
export function TaskMentionPicker({
  query,
  onPick,
}: {
  /** What follows the `+`; empty right after typing it. */
  query: string;
  onPick: (option: TaskMentionOption) => void;
}) {
  const { tokens } = useFrappTheme();
  const styles = useMemo(() => createMentionListStyles(tokens), [tokens]);
  const own = useMemo(() => createStyles(tokens), [tokens]);
  const { options, isLoading } = useTaskMentionOptions(query);
  const now = new Date();
  if (options.length === 0) {
    return (
      <View
        style={styles.mentionList}
        accessibilityLabel={isLoading ? "Loading tasks" : undefined}
        accessibilityState={{ busy: isLoading }}
      >
        <Text style={styles.mentionEmpty}>
          {/* While the tasks load the box holds its place with nothing in it
              to misread, as web's does. */}
          {isLoading ? " " : TASK_MENTION_NO_MATCH}
        </Text>
      </View>
    );
  }
  return (
    <ScrollView
      accessibilityLabel="Tasks to mention"
      keyboardShouldPersistTaps="always"
      style={[styles.mentionList, styles.mentionListScroll]}
    >
      {options.map((option) => {
        const facts = taskMentionFacts(option, now);
        const factLine = facts.map((fact) => fact.text).join(", ");
        return (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityLabel={`Mention task ${option.title}${factLine ? `. ${factLine}` : ""}`}
            onPress={() => onPick(option)}
            style={({ pressed }) => [
              styles.mentionRow,
              pressed ? styles.mentionRowPressed : null,
            ]}
          >
            {/* In the avatar's slot, so titles line up with the `@` list's
                names. */}
            <View style={own.markSlot}>
              <View style={[own.mark, option.done ? own.markDone : null]}>
                {option.done ? (
                  <CheckGlyph
                    color={tokens.color.text.mutedForeground}
                    size={MARK_CHECK_SIZE}
                  />
                ) : null}
              </View>
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.mentionName,
                own.title,
                option.done ? own.done : null,
              ]}
            >
              {option.title}
            </Text>
            {facts.length > 0 ? (
              // The facts give way before the title does (rulebook § 2).
              <Text numberOfLines={1} style={[styles.mentionKind, own.facts]}>
                {facts.map((fact, index) => (
                  <Text
                    key={index}
                    style={fact.overdue ? own.overdue : undefined}
                  >
                    {index > 0 ? " · " : ""}
                    {fact.text}
                  </Text>
                ))}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** The check inside the small checkbox. */
const MARK_CHECK_SIZE = 10;
/** The checkbox, at web's `h-3.5` mark size. */
const MARK_SIZE = 14;

function createStyles(tokens: SignetTokens) {
  const box = taskCheckboxStyles(tokens, MARK_SIZE);
  return StyleSheet.create({
    // The `@` list's avatar slot, so titles line up with its names.
    markSlot: {
      width: MENTION_AVATAR_SIZE,
      height: MENTION_AVATAR_SIZE,
      alignItems: "center",
      justifyContent: "center",
    },
    // The task row's checkbox (`taskCheckboxStyles`), small.
    mark: box.checkbox,
    markDone: box.checkboxDone,
    // The title takes the row's room first and gives way last.
    title: { flexShrink: 1 },
    done: { color: tokens.color.text.mutedForeground },
    // The facts give way first, down to a share of the row.
    facts: { flexShrink: 3, maxWidth: "45%", marginLeft: "auto" },
    overdue: { color: tokens.color.semantic.destructiveText },
  });
}
