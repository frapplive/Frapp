import { StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import type { RushNote, RushPipelineCandidate } from "@repo/hooks";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import {
  rushNoteDay,
  useRushNewest,
  useRushNoteComposer,
  useRushNoteLine,
  type RushNoteAction,
  type RushNoteLineProps,
  type RushProspectFaces,
} from "@repo/hooks/rush-prospect-pane";
import { RUSH_NOTE_MAX } from "@repo/validation";
import { useSettledPress } from "@/lib/use-settled-press";
import {
  color,
  composerAnatomy as anatomy,
  radius,
  space,
  text,
  useEntryPad,
} from "@repo/theme/phone";
import { Note } from "@repo/ui/phone/note";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { Face } from "@repo/ui/phone/face";
import { entryPaint } from "@repo/ui/phone/entry-paint";
import { TextArea } from "@repo/ui/phone/field";
import { MoreMenu, type MenuEntry } from "@repo/ui/phone/menu";
import { useAccent } from "@repo/ui/phone/around";
import { LinkButton } from "@repo/ui/phone/link-button";
import { SendButton } from "../ui/send-button";
import type { SymbolName } from "@repo/ui/phone/symbol";
import { failed } from "./failed";

const NOTE_ACTION_SYMBOLS: Record<RushNoteAction["action"], SymbolName> = {
  edit: "edit",
  delete: "delete",
};

/** What members wrote about them, the newest last, beside where one writes. */
export function Notes({
  notes,
  faces,
  viewerId,
  today,
  ...of
}: Omit<RushNoteLineProps, "note" | "mine"> & {
  notes: readonly RushNote[];
  faces: RushProspectFaces;
  viewerId: string | null;
  today: string;
}) {
  const shown = useRushNewest(notes, "last");
  return (
    <>
      {shown.showAll ? (
        <LinkButton
          track="Prospect: all notes"
          label={shown.showAll.label}
          onPress={shown.showAll.show}
        />
      ) : null}
      {shown.items.map((note) => (
        <NoteLine
          key={note.id}
          {...of}
          note={note}
          mine={viewerId !== null && note.author_id === viewerId}
          faces={faces}
          today={today}
        />
      ))}
    </>
  );
}

/**
 * One note. Its author edits it in place or deletes it while their role writes
 * notes (`rush:notes`), and `rush:manage` deletes anyone's, as the API allows.
 */
function NoteLine({
  faces,
  today,
  ...props
}: RushNoteLineProps & { faces: RushProspectFaces; today: string }) {
  const { note, mine } = props;
  const line = useRushNoteLine({ ...props, failed });
  const { editing, setEditing, setDeleting } = line;
  const save = useSettledPress(line.save);
  const entries: MenuEntry[] = line.actions.map(({ action, ...entry }) => ({
    ...entry,
    icon: NOTE_ACTION_SYMBOLS[action],
  }));
  return (
    <>
      <Note
        face={
          <Face
            size="medium"
            name={note.author_name}
            src={faces.avatarFor(note.author_id)}
            tint={faces.avatarTintFor(note.author_id)}
          />
        }
        name={mine ? WORDS.you : note.author_name}
        day={rushNoteDay(note, today)}
        writing={editing !== null}
        words={
          editing === null ? (
            note.body
          ) : (
            <View style={styles.editing}>
              <TextArea
                accessibilityLabel={WORDS.editNote}
                value={editing}
                autoFocus
                maxLength={RUSH_NOTE_MAX}
                onChangeText={setEditing}
              />
              <View style={styles.editActions}>
                <Button label={WORDS.cancel} onPress={() => setEditing(null)} />
                <Button
                  variant="main"
                  label={WORDS.save}
                  pending={line.saving}
                  unmet={line.unmet}
                  onPress={save}
                />
              </View>
            </View>
          )
        }
        menu={
          editing === null && entries.length > 0 ? (
            <MoreMenu
              size="small"
              label={WORDS.noteMenu(note.author_name)}
              entries={entries}
            />
          ) : null
        }
      />
      <Dialog
        open={line.deleting}
        onClose={() => setDeleting(false)}
        title={WORDS.deleteQuestion}
        line={WORDS.deleteLine(mine, note.author_name)}
        actions={
          <>
            <Button
              variant="quiet"
              label={WORDS.cancel}
              onPress={() => setDeleting(false)}
            />
            <Button
              variant="danger"
              label={WORDS.deleteNote}
              pending={line.removing}
              onPress={line.remove}
            />
          </>
        }
      />
    </>
  );
}

/**
 * Where a note is written (`rush:notes`): one round field that grows with it,
 * and Send. A half-written one is kept per prospect, so opening another and
 * coming back finds it.
 */
export function NoteField({
  candidate,
  draftable,
}: {
  candidate: RushPipelineCandidate;
  draftable: boolean;
}) {
  const accent = useAccent();
  const { fontScale } = useWindowDimensions();
  const pad = useEntryPad(anatomy.field, anatomy.fieldPad);
  const { draft, setDraft, body, submit } = useRushNoteComposer({
    candidateId: candidate.id,
    draftable,
    failed,
  });
  return (
    <View style={styles.field}>
      <TextInput
        accessibilityLabel={WORDS.noteLabel(candidate.display_name)}
        placeholder={WORDS.notePlaceholder(candidate.display_name)}
        value={draft}
        maxLength={RUSH_NOTE_MAX}
        multiline
        {...entryPaint(accent)}
        onChangeText={setDraft}
        style={[
          styles.words,
          pad,
          { maxHeight: anatomy.fieldMax * Math.max(1, fontScale) },
        ]}
      />
      <SendButton
        track="Prospect: add note"
        label={WORDS.addNote}
        glyph="send"
        ready={body !== ""}
        why={body ? null : WORDS.writeFirst}
        inert={!body}
        onPress={submit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  editing: { gap: space[2], paddingTop: space[1] },
  editActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: space[2],
  },
  field: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: anatomy.gap,
    minHeight: anatomy.height,
    padding: anatomy.inset,
    paddingLeft: anatomy.fieldStart,
    borderRadius: radius.drop,
    backgroundColor: color.fillControl,
  },
  words: {
    flex: 1,
    minHeight: anatomy.control,
    ...text(anatomy.field),
    color: color.text,
    paddingHorizontal: 0,
    paddingTop: anatomy.fieldPad,
    paddingBottom: anatomy.fieldPad,
  },
});
