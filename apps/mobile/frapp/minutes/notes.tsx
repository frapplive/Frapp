import { useEffect, useRef } from "react";
import { AccessibilityInfo, StyleSheet, Text, View } from "react-native";
import {
  RECORDING_SCREEN_WORDS,
  type useRecordingScreen,
} from "@repo/hooks/meeting-capture";
import { color, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { copyText } from "../ui/copy";
import { Sortable } from "../ui/sortable";

/**
 * The notes taken with a recording, and the box that adds one (#8045;
 * Paul, 2026-12-15: the box was one line, had no way to save, and a note
 * left the list once it was saved). One piece for every place a recording's
 * notes show, so they can't differ.
 *
 * The list is every line of the note-taker's notes, each under its time. A
 * note is on it from the moment it is added: grey until the server holds
 * it, and marked with a way to try again if its save didn't land (it is
 * also tried again by itself). One the server refused says why, and its
 * menu copies its words or takes it off the list; it is never sent again.
 * A note that doesn't save is said to a screen reader, which nothing on
 * the row would otherwise tell.
 *
 * Add a note opens the note box over the keyboard (`NoteComposer`,
 * `recorder-bar.tsx`), which the recorder's bar opens too, so there is one
 * box however a note is started. It is offered only where notes can be
 * taken (`canNote`) and the page has a box to open; the list of what
 * didn't save stays either way.
 */
export function RecordingNotes({
  screen,
  onAdd,
}: {
  screen: ReturnType<typeof useRecordingScreen>;
  /** Opens the note box. */
  onAdd?: () => void;
}) {
  const unsaved = screen.notes.filter(
    (note) => note.state === "failed" || note.state === "refused",
  );
  const said = useRef(new Set<number>());
  useEffect(() => {
    for (const note of unsaved) {
      if (note.key === null || said.current.has(note.key)) continue;
      said.current.add(note.key);
      AccessibilityInfo.announceForAccessibility(
        RECORDING_SCREEN_WORDS.noteNotSavedSaid(note.text),
      );
    }
  }, [unsaved]);

  return (
    <View style={styles.notes}>
      {screen.notes.length > 0 ? (
        <Sortable
          label={RECORDING_SCREEN_WORDS.notes}
          movable={false}
          onMove={() => {}}
          rows={screen.notes.map((note, index) => {
            const key = note.key;
            return {
              key: key === null ? `saved-${index}` : `mine-${key}`,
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
              meta:
                note.state === "refused"
                  ? (note.why ?? RECORDING_SCREEN_WORDS.noteNotSaved)
                  : note.state === "failed"
                    ? RECORDING_SCREEN_WORDS.noteNotSaved
                    : undefined,
              trailing:
                note.state === "failed" ? (
                  <IconButton
                    symbol="retry"
                    size="base"
                    label={RECORDING_SCREEN_WORDS.retryNote}
                    hint={note.text}
                    onPress={screen.retry}
                  />
                ) : undefined,
              // Trying a refused note again would only be refused again:
              // its words can be taken elsewhere, and the row cleared.
              menu:
                note.state === "refused" && key !== null
                  ? [
                      {
                        label: RECORDING_SCREEN_WORDS.copyNote,
                        icon: "copy" as const,
                        onSelect: () =>
                          copyText(
                            note.text,
                            RECORDING_SCREEN_WORDS.noteCopied,
                            "Copy note",
                          ),
                      },
                      {
                        label: RECORDING_SCREEN_WORDS.removeNote,
                        icon: "delete" as const,
                        danger: true,
                        onSelect: () => screen.remove(key),
                      },
                    ]
                  : undefined,
            };
          })}
        />
      ) : null}
      {screen.canNote && onAdd ? (
        <View style={styles.add}>
          <Button
            size="base"
            symbol="plus"
            label={RECORDING_SCREEN_WORDS.addNote}
            onPress={onAdd}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  notes: { gap: space[3] },
  // The list is a group inside the screen's inset; the button lines up
  // with it, sized to its words.
  add: { flexDirection: "row", marginHorizontal: size.screenInset },
  time: {
    ...text("label", "semibold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  pending: { color: color.textMuted },
});
