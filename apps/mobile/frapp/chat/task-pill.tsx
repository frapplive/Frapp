import { useContext } from "react";
import { StyleSheet, Text } from "react-native";
import { taskMentionShown, useNowDate, useTaskMention } from "@repo/hooks";
import { recordMentionToken } from "@repo/validation";
import { color, font } from "@repo/theme/phone";
import { openBodyLink } from "./open-link";
import { OnAccentContext } from "./on-accent";
import { OverBackgroundContext } from "./over-background";

/**
 * A task a message links, in its words where the token was (#6485; web's
 * `TaskPill`, #6450 step 3e): the title, then the chip's facts, who has it,
 * its due or "Done" and "Reminded N times" (`taskMentionShown`, which web's
 * pill and today's chip read too). The body holds only the task's token, so
 * each reader asks for the title (`useTaskMention`), and a reader who can't
 * see the task reads "a task".
 *
 * It is a run inside the body's one `Text`, which takes a fill but no
 * padding, radius or symbol, so the fill alone sets it apart, as it does
 * code. A task the reader can see opens its screen (`/task`, #7007),
 * as web's pill opens its page; "a task" opens nothing.
 */
export function TaskPill({ taskId }: { taskId: string }) {
  const read = useTaskMention(taskId);
  // The shared clock, so a due turns overdue while the channel stays open.
  const shown = taskMentionShown(read.data, useNowDate());
  const onAccent = useContext(OnAccentContext);
  const overBackground = useContext(OverBackgroundContext);
  return (
    <Text
      testID="task-pill"
      {...(shown.muted
        ? null
        : {
            accessibilityRole: "link" as const,
            onPress: () => openBodyLink(recordMentionToken("task", taskId)),
          })}
      style={[
        styles.pill,
        (onAccent || overBackground) && styles.opaque,
        (shown.muted || shown.done) && styles.muted,
      ]}
    >
      {/* "a task" and the other muted labels never split across lines. */}
      {shown.muted ? shown.title.replace(/ /g, "\u00a0") : shown.title}
      {shown.facts.map((fact) => (
        <Text
          key={fact.text}
          style={[styles.fact, fact.overdue && styles.overdue]}
        >
          {/* A non-breaking space before "·", so a line never starts on it,
              and each fact's own spaces hold it together, as web's pill
              does; the pill may still break between facts. */}
          {`\u00a0· ${fact.text.replace(/ /g, "\u00a0")}`}
        </Text>
      ))}
    </Text>
  );
}

const styles = StyleSheet.create({
  pill: {
    fontFamily: font.semibold,
    backgroundColor: color.fillActive,
    color: color.text,
  },
  // On the viewer's own bubble, and over a chat background: an opaque fill,
  // never a see-through one over the accent or over a paint. A pill's faint
  // facts and an overdue one are measured on `raised`, not on whatever a
  // chapter picked (`chat-background-contrast.spec.ts`).
  opaque: { backgroundColor: color.raised },
  muted: { color: color.textMuted },
  fact: { fontFamily: font.regular, color: color.textFaint },
  overdue: { color: color.bad },
});
