import { StyleSheet, Text, View } from "react-native";
import {
  RECORDING_SCREEN_WORDS,
  type useRecordingScreen,
} from "@repo/hooks/meeting-capture";
import { MEETING_NOTES_MAX_LENGTH } from "@repo/validation";
import { color, size, space, text } from "../theme";
import { IconButton } from "../ui/button";
import { SendButton } from "../ui/send-button";
import { Sortable } from "../ui/sortable";
import { WriteBox } from "../ui/write-box";

/**
 * The notes taken with a recording, and the box that adds one (#8045;
 * Paul, 2026-12-15: the box was one line, had no way to save, and a note
 * left the list once it was saved). One piece for every place a recording's
 * notes show, so they can't differ.
 *
 * The list is every line of the note-taker's notes, each note under its
 * time. A note is on it from the moment it is added: grey until the server
 * holds it, and marked with a way to try again if its save didn't land (it
 * is also tried again by itself). One the server refused is marked alone.
 *
 * The box grows with what is typed. Return is a new line; the arrow saves
 * the note, and is grey while the box is empty.
 */
export function RecordingNotes({
  screen,
}: {
  screen: ReturnType<typeof useRecordingScreen>;
}) {
  const ready = screen.draft.trim().length > 0;
  return (
    <View style={styles.notes}>
      {screen.notes.length > 0 ? (
        <Sortable
          label={RECORDING_SCREEN_WORDS.notes}
          movable={false}
          onMove={() => {}}
          rows={screen.notes.map((note, index) => {
            const unsaved = note.state === "failed" || note.state === "refused";
            return {
              key: `${index}-${note.time ?? ""}`,
              label: note.time ? `${note.time} ${note.text}` : note.text,
              title: note.text,
              lead: note.time ? (
                <Text
                  style={[styles.time, note.state !== "saved" && styles.pending]}
                >
                  {note.time}
                </Text>
              ) : undefined,
              quiet: note.state !== "saved",
              meta: unsaved ? RECORDING_SCREEN_WORDS.noteNotSaved : undefined,
              // No Try again on a note the server refused: it would only be
              // refused again.
              trailing: note.state === "failed" ? (
                <IconButton
                  symbol="retry"
                  size="base"
                  label={RECORDING_SCREEN_WORDS.retryNote}
                  onPress={screen.retry}
                />
              ) : undefined,
            };
          })}
        />
      ) : null}
      <View style={styles.box}>
        <WriteBox
          layout="row"
          value={screen.draft}
          onChange={screen.write}
          placeholder={RECORDING_SCREEN_WORDS.addNote}
          label={RECORDING_SCREEN_WORDS.addNoteLabel}
          maxLength={MEETING_NOTES_MAX_LENGTH}
          send={
            <SendButton
              testID="save-note"
              label={RECORDING_SCREEN_WORDS.saveNote}
              ready={ready}
              why={null}
              glyph="send"
              inert={!ready}
              onPress={() => screen.add()}
            />
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  notes: { gap: space[3] },
  // The list is a group inside the screen's inset; the box lines up with it.
  box: { marginHorizontal: size.screenInset },
  time: {
    ...text("label", "semibold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  pending: { color: color.textMuted },
});
