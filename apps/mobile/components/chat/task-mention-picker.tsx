import { useMemo } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import {
  useCurrentChapter,
  useTaskMentionOptions,
  type TaskMentionOption,
} from "@repo/hooks";
import { isModuleEnabled } from "@repo/validation";
import { NAV_GLYPHS } from "@repo/theme/nav-glyphs";
import { NavGlyph } from "@/components/nav-glyph";
import { CheckGlyph } from "@/components/tasks/task-glyphs";
import { formatDueSubtitle } from "@/lib/tasks/format";
import { useFrappTheme } from "@/lib/theme";
import {
  createMentionListStyles,
  MENTION_ROLE_GLYPH_SIZE,
} from "./mention-picker";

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
 * Each row is the task glyph (a check once it is done), its title, and its
 * due as the task row says it ("Due Friday"), or Done. Mounted only while a
 * `+` query is open, so nothing is read until the member asks.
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
  const { options, isLoading } = useTaskMentionOptions(query);
  const now = new Date();
  // The role row's neutral glyph colour (foundations.md §6).
  const glyphColor = tokens.color.text.mutedForeground;
  if (options.length === 0) {
    return (
      <View style={styles.mentionList}>
        <Text style={styles.mentionEmpty}>
          {isLoading ? "Loading tasks…" : "No matching tasks"}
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
        const fact = option.done
          ? "Done"
          : formatDueSubtitle(option.due_date, now);
        return (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityLabel={`Mention task ${option.title}${fact ? `. ${fact}` : ""}`}
            onPress={() => onPick(option)}
            style={({ pressed }) => [
              styles.mentionRow,
              pressed ? styles.mentionRowPressed : null,
            ]}
          >
            <View style={styles.mentionAvatar}>
              {option.done ? (
                <CheckGlyph color={glyphColor} size={MENTION_ROLE_GLYPH_SIZE} />
              ) : (
                <NavGlyph
                  paths={NAV_GLYPHS.tasks}
                  color={glyphColor}
                  size={MENTION_ROLE_GLYPH_SIZE}
                />
              )}
            </View>
            <Text numberOfLines={1} style={styles.mentionName}>
              {option.title}
            </Text>
            {fact ? <Text style={styles.mentionKind}>{fact}</Text> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
