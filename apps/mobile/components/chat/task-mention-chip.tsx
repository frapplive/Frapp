import { useCallback, useMemo } from "react";
import { StyleSheet, Text } from "react-native";
import { router } from "expo-router";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  taskDueLine,
  useActiveChapterId,
  taskMentionKeys,
  useTaskMention,
  type TaskMention,
} from "@repo/hooks";
import {
  remindedTimesLabel,
  TASK_MENTION_HIDDEN_LABEL,
  taskPickLabel,
} from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import { queryClient as appQueryClient } from "@/lib/query-client";
import { typeRole, useFrappTheme } from "@/lib/theme";

/**
 * A task mentioned in a message (#6485, `spec/behavior/chat/README.md`
 * § Mentioning a task), drawn in the body where its token was, as Linear and
 * GitHub draw an issue link: its title (struck once done), then quiet
 * caption-sized facts, who has it, its due and "Reminded 3 times" once it has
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
  return (
    <Text
      testID="task-mention-chip"
      accessibilityRole={shown.opens ? "link" : undefined}
      onPress={shown.opens ? () => openTaskMention(taskId) : undefined}
      onLongPress={shown.opens ? onLongPress : undefined}
      suppressHighlighting
      style={[styles.chip, { fontFamily }]}
    >
      {/* No inline glyph: a View inside the body's Text sat above the line
          and could be left at a line's end while the words wrapped (#6485
          captures). The fill sets the run apart; a done title is struck. */}
      <Text
        style={
          shown.muted
            ? styles.muted
            : shown.done
              ? [styles.title, styles.done]
              : styles.title
        }
      >
        {/* "a task" and the other muted labels never split across lines. */}
        {shown.muted ? shown.title.replace(/ /g, "\u00a0") : shown.title}
      </Text>
      {shown.facts.map((fact) => (
        <Text
          key={fact.text}
          style={fact.overdue ? styles.overdue : styles.fact}
        >
          {/* A non-breaking space before "·", so a line never starts on it,
              and a plain one after, so the run can still break between
              facts; each fact's own spaces hold it together. */}
          {`\u00a0· ${fact.text.replace(/ /g, "\u00a0")}`}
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

/**
 * The label an edit shows in place of a task's token (#6509): the `+` pick's
 * label of what this reader's chip says, read from the chip's cache, so the
 * box says "+Book the venue" where the message showed that chip. A task this
 * reader can't see reads "+a task", and one not read yet "+Task"; each still
 * saves as its own token.
 */
export function useTaskMentionLabelFor(): (taskId: string) => string {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useCallback(
    (taskId: string) =>
      taskPickLabel(
        taskMentionShown(
          queryClient.getQueryData<TaskMention | null>(
            taskMentionKeys.one(chapterId, taskId),
          ),
          new Date(),
        ).title,
      ),
    [queryClient, chapterId],
  );
}

/** Opens a mentioned task's screen, as a task push does. */
export function openTaskMention(taskId: string): void {
  router.push({ pathname: "/task-details", params: { id: taskId } });
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    // Inline code's recipe: the neutral fill sets the run apart.
    chip: {
      backgroundColor: tokens.color.surface.popover,
    },
    title: { color: tokens.color.text.foreground },
    done: {
      color: tokens.color.text.mutedForeground,
      textDecorationLine: "line-through",
    },
    muted: { color: tokens.color.text.muted },
    // Caption-sized facts, as web's chip draws them.
    fact: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    overdue: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructiveText,
    },
  });
}
