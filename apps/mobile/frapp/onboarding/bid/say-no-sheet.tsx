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
 * `RUSH_BID_DECLINE_NOTE_MAX`, and optional), then Say no and Keep it open.
 *
 * Both are quiet buttons in the body, not the sheet's filled commit: saying
 * no to a bid is a fair answer but not one to nudge toward, and Keep it open
 * is the easy way out (the board's note: "Kind and quiet: no red button").
 * The join flow's stacked wide buttons are the one place they are allowed
 * (principle 12). Keep it open closes the sheet and changes nothing, and a
 * typed note goes with it: the member just said they aren't sending it. A
 * tap outside or a drag down, which can be a slip, asks first once a note
 * is typed.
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
  // Closing throws the note away (after asking, when there is one), so the
  // next Say no starts empty rather than sending what was discarded.
  const close = () => {
    setNote("");
    onClose();
  };
  return (
    <Sheet
      track="say-no-sheet: say no title"
      open={open}
      onClose={close}
      title={BID_WORDS.sayNoTitle(chapter)}
      changed={note.trim().length > 0}
      // Keep it open is this sheet's way out.
      cancel={false}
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
        <Button
          wide
          variant="quiet"
          label={BID_WORDS.sayNo}
          pending={pending}
          onPress={() => onSayNo(note.trim() ? note.trim() : null)}
        />
        <Button
          wide
          variant="quiet"
          label={BID_WORDS.keepOpen}
          pending={pending}
          onPress={close}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3], paddingBottom: space[2] },
  line: { ...text("meta"), color: color.textMuted },
});
