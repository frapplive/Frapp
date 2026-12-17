import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { BID_WORDS, RUSH_BID_DECLINE_NOTE_MAX } from "@repo/validation";
import { color, space, text } from "../../theme";
import { Button } from "../../ui/button";
import { Field, TextArea } from "../../ui/field";
import { Sheet } from "../../ui/sheet";

/**
 * Saying no (`N-BidStates`, "Saying no"; Cutover 4.3, #6561): a sheet over
 * the house, not a new screen, so the house stays behind it. "Say no to
 * Northfield?", who will see the answer, a note only the chair reads (up to
 * `RUSH_BID_DECLINE_NOTE_MAX`, and optional), then Say no at the sheet's
 * foot with Keep it open beside it.
 *
 * Say no is the sheet's commit, not a red one: saying no to a bid is a fair
 * answer, not a mistake (the board's note). Keep it open, a tap outside or
 * a drag down closes the sheet and changes nothing (asking first once a
 * note is typed).
 */
export function SayNoSheet({
  open,
  chapter,
  extender,
  pending,
  error,
  onSayNo,
  onClose,
}: {
  open: boolean;
  chapter: string;
  extender: string | null;
  pending: boolean;
  error: string | null;
  onSayNo: (note: string | null) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={BID_WORDS.sayNoTitle(chapter)}
      changed={note.trim().length > 0}
      commit={{
        label: BID_WORDS.sayNo,
        pending,
        onPress: () => onSayNo(note.trim() ? note.trim() : null),
      }}
      options={
        <Button
          size="base"
          label={BID_WORDS.keepOpen}
          pending={pending}
          onPress={onClose}
        />
      }
    >
      <View style={styles.body}>
        <Text style={styles.line}>{BID_WORDS.sayNoLine(extender)}</Text>
        <Field label={BID_WORDS.noteLabel(extender)} error={error}>
          <TextArea
            value={note}
            maxLength={RUSH_BID_DECLINE_NOTE_MAX}
            disabled={pending}
            onChangeText={setNote}
          />
        </Field>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3], paddingBottom: space[2] },
  line: { ...text("meta"), color: color.textMuted },
});
