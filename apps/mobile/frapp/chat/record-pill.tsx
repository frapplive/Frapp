import { useContext } from "react";
import { StyleSheet, Text } from "react-native";
import {
  recordMentionShown,
  useNowDate,
  useRecordMention,
  type LinkedMentionKind,
} from "@repo/hooks";
import { color, font } from "../theme";
import { OnAccentContext } from "./on-accent";

/**
 * An event or a document a message links, in its words where the token was
 * (#6843; web's `RecordPill`), `TaskPill`'s twin: the name, then the event's
 * day or "Document" (`recordMentionShown`, which web's pill reads too). The
 * body holds only the record's token, so each reader asks for the name
 * (`useRecordMention`), and a reader who can't open the record reads "an
 * event" or "a document".
 *
 * It is a run inside the body's one `Text`, which takes a fill but no
 * padding, radius or symbol, so the fill alone sets it apart, as it does the
 * task's pill. It opens nothing yet, for the task pill's reason: events and
 * documents have no screen in the new look until their family is built, and
 * a screen of today's app is never pushed over the new shell.
 */
export function RecordPill({
  kind,
  id,
}: {
  kind: LinkedMentionKind;
  id: string;
}) {
  const read = useRecordMention({ kind, id });
  const shown = recordMentionShown(kind, read.data, useNowDate());
  const onAccent = useContext(OnAccentContext);
  return (
    <Text
      testID={`${kind}-pill`}
      style={[
        styles.pill,
        onAccent && styles.onAccent,
        shown.muted && styles.muted,
      ]}
    >
      {/* "an event" and the other muted labels never split across lines. */}
      {shown.muted ? shown.title.replace(/ /g, "\u00a0") : shown.title}
      {shown.fact ? (
        <Text style={styles.fact}>
          {/* A non-breaking space before "·", so a line never starts on it,
              and the fact's own spaces hold it together, as web's pill does. */}
          {`\u00a0· ${shown.fact.replace(/ /g, "\u00a0")}`}
        </Text>
      ) : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  pill: {
    fontFamily: font.semibold,
    backgroundColor: color.fillActive,
    color: color.text,
  },
  // On the viewer's own bubble: an opaque fill, never one over the accent.
  onAccent: { backgroundColor: color.raised },
  muted: { color: color.textMuted },
  fact: { fontFamily: font.regular, color: color.textFaint },
});
