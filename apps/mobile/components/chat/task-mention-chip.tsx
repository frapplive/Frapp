import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import type { QueryClient } from "@tanstack/react-query";
import {
  taskDueLine,
  taskMentionKeys,
  useTaskMention,
  type TaskMention,
} from "@repo/hooks";
import {
  remindedTimesLabel,
  TASK_MENTION_HIDDEN_LABEL,
} from "@repo/validation";
import { NAV_GLYPHS } from "@repo/theme/nav-glyphs";
import { SignetTokens } from "@repo/theme/signet";
import { NavGlyph } from "@/components/nav-glyph";
import { CheckGlyph } from "@/components/tasks/task-glyphs";
import { queryClient as appQueryClient } from "@/lib/query-client";
import { useFrappTheme } from "@/lib/theme";

/**
 * A task mentioned in a message (#6485, `spec/behavior/chat/README.md`
 * § Mentioning a task), drawn in the body where its token was, as Linear and
 * GitHub draw an issue link: the task glyph (a check once done), its title,
 * then quiet facts, who has it, its due and "Reminded 3 times" once it has
 * been. A tap opens the task's screen.
 *
 * It is a run inside the body's one `Text` (`message-markdown.tsx` says why),
 * so it is set apart the way inline code is, by a neutral fill, since a nested
 * `Text` takes a fill but no padding or radius; the glyph is an inline view.
 * Neutral, not the accent or the `@` chip's amber: a task is a thing, not a
 * ping to the reader (`foundations.md` § Where the accent goes).
 *
 * The title is never in the body: each reader's client asks for it
 * (`useTaskMention`), and the API answers only to a reader who may see the
 * task. Hidden from this reader, it reads "a task", muted, and opens nothing;
 * deleted, "Removed task"; while the read is out, "Task".
 */
export function TaskMentionChip({
  taskId,
  fontFamily,
  onLongPress,
}: {
  taskId: string;
  /** The run's face, so the chip keeps the weight of the text around it. */
  fontFamily: string;
  /** The row's long-press, which a nested `Text` with `onPress` would claim. */
  onLongPress?: () => void;
}) {
  const { tokens } = useFrappTheme();
  const styles = useMemo(() => createStyles(tokens), [tokens]);
  const mention = useTaskMention(taskId).data ?? undefined;
  const shown = taskMentionShown(mention, new Date());
  const glyphColor = shown.muted
    ? tokens.color.text.muted
    : tokens.color.text.mutedForeground;
  return (
    <Text
      testID="task-mention-chip"
      accessibilityRole={shown.opens ? "link" : undefined}
      onPress={shown.opens ? () => openTaskMention(taskId) : undefined}
      onLongPress={shown.opens ? onLongPress : undefined}
      suppressHighlighting
      style={[styles.chip, { fontFamily }]}
    >
      <View style={styles.glyph}>
        {shown.done ? (
          <CheckGlyph color={glyphColor} size={TASK_CHIP_GLYPH_SIZE} />
        ) : (
          <NavGlyph
            paths={NAV_GLYPHS.tasks}
            color={glyphColor}
            size={TASK_CHIP_GLYPH_SIZE}
          />
        )}
      </View>{" "}
      <Text style={shown.muted ? styles.muted : styles.title}>
        {shown.title}
      </Text>
      {shown.facts.map((fact) => (
        <Text
          key={fact.text}
          style={fact.overdue ? styles.overdue : styles.fact}
        >
          {` · ${fact.text}`}
        </Text>
      ))}
    </Text>
  );
}

/** What the chip says for one read of its task. Exported for the spec. */
export interface TaskMentionShown {
  title: string;
  facts: { text: string; overdue: boolean }[];
  /** Hidden, removed or still loading: muted, with no facts. */
  muted: boolean;
  done: boolean;
  /** Only a task the reader may see opens. */
  opens: boolean;
}

/** The chip's words for a read: `undefined` while it is out, `null` when the API had no row. */
export function taskMentionShown(
  mention: TaskMention | null | undefined,
  now: Date,
): TaskMentionShown {
  if (mention === undefined) {
    return { title: "Task", facts: [], muted: true, done: false, opens: false };
  }
  if (mention === null || mention.state === "removed") {
    return {
      title: "Removed task",
      facts: [],
      muted: true,
      done: false,
      opens: false,
    };
  }
  if (mention.state !== "ok" || !mention.title) {
    return {
      title: TASK_MENTION_HIDDEN_LABEL,
      facts: [],
      muted: true,
      done: false,
      opens: false,
    };
  }
  const done = mention.done === true;
  const facts: TaskMentionShown["facts"] = [];
  if (mention.assignee_name) {
    facts.push({ text: mention.assignee_name, overdue: false });
  }
  if (done) {
    facts.push({ text: "Done", overdue: false });
  } else {
    // The shared due line (`taskDueLine`), so a chip turns red on the same
    // day on both clients.
    const due = taskDueLine(
      mention.due_at ?? mention.due_date,
      mention.status ?? "TODO",
      now,
    );
    if (due) facts.push(due);
  }
  const reminded = remindedTimesLabel(mention.reminder_count);
  if (reminded) facts.push({ text: reminded, overdue: false });
  return { title: mention.title, facts, muted: false, done, opens: true };
}

/**
 * Whether a chip for this task opens it now: the read this reader already has
 * (`taskMentionKeys.one`) says it may see the task. A screen reader's "Open
 * task" asks this at the moment it runs, so a hidden, removed or still-loading
 * chip opens nothing there either, as a tap on it doesn't.
 */
export function taskMentionOpens(
  taskId: string,
  client: QueryClient = appQueryClient,
): boolean {
  const reads = client.getQueriesData<TaskMention | null>({
    predicate: (query) => {
      const chapterId = query.queryKey[1];
      const key = taskMentionKeys.one(
        typeof chapterId === "string" ? chapterId : null,
        taskId,
      );
      return (
        query.queryKey.length === key.length &&
        key.every((part, index) => query.queryKey[index] === part)
      );
    },
  });
  return reads.some(([, read]) => taskMentionShown(read, new Date()).opens);
}

/** Opens a mentioned task's screen, as a task push does. */
export function openTaskMention(taskId: string): void {
  router.push({ pathname: "/task-details", params: { id: taskId } });
}

const TASK_CHIP_GLYPH_SIZE = 14;

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    // Inline code's recipe: the neutral fill sets the run apart.
    chip: {
      backgroundColor: tokens.color.surface.popover,
    },
    glyph: {
      width: TASK_CHIP_GLYPH_SIZE,
      height: TASK_CHIP_GLYPH_SIZE,
    },
    title: { color: tokens.color.text.foreground },
    muted: { color: tokens.color.text.muted },
    fact: { color: tokens.color.text.mutedForeground },
    overdue: { color: tokens.color.semantic.destructiveText },
  });
}
