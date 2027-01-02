import { type RefObject, useState } from "react";
import { StyleSheet, type TextInput, View } from "react-native";
import { dictationPlace } from "@repo/chat-core/composer-model";
import { useCleanDictation } from "@repo/hooks/use-ask-dictation";
import {
  ASK_ATTACH_COPY,
  ASK_COPY,
  ASK_QUESTION_MAX_LENGTH,
  type AskAttachedKind,
} from "@repo/validation";
import { DICTATION_COPY } from "@/lib/dictation/dictation-words";
import { useFieldDictation } from "@/lib/dictation/use-field-dictation";
import { useSendWhenHeard } from "@/lib/dictation/use-send-when-heard";
import { useFocusWhenPicked } from "@/lib/photo-pick";
import { composerAnatomy as anatomy, space } from "@repo/theme/phone";
import { useSettle } from "@repo/ui/phone/one-press";
import { Round } from "@repo/ui/phone/bar-middle";
import {
  DictationHeard,
  DictationLevel,
  DictationMic,
  DictationOver,
  DictationStop,
} from "../ui/dictation";
import { DropFoot, dropParts } from "../ui/drop-foot";
import { DropWords } from "../ui/drop-words";
import { holdHoverWord, useHoverWord } from "@repo/ui/phone/hover-word";
import { SendButton } from "@repo/ui/phone/send-button";
import {
  AskAttachedChips,
  AskAttachPlus,
  AskFieldPhotos,
  AskAttachSheet,
  type AskAttachments,
} from "./ask-attach";
import { useAskPhotoPick } from "./ask-photos";
import { clearFailure, errorToast } from "@repo/ui/phone/toast";
import { useFailureToast } from "@repo/ui/phone/failure-toast";

const PHOTO_REFUSED = "ask-field: photo refused";

/** Why the library or camera refused a pick, or `null` for one it took. */
function sayRefused(line: string | null) {
  if (line) errorToast({ line, track: PHOTO_REFUSED });
  else clearFailure(PHOTO_REFUSED);
}

/**
 * Frapp Intelligence's one field on the phone (R11Start, R11Answer): a
 * question or a request, typed or said in one place. Web's
 * `frapp/ask/ask-field.tsx` mirrored, less the mic (web has none). It is the
 * bar, as every chat's box is (`DropFoot`), and grows with what is typed.
 *
 * Dictation (#5276) is the chat composer's, from the same parts. Its mic
 * gives way to Send with the first word, and a row in the plus says more on
 * (`dictationPlace`); while it listens, the words heard over
 * cancel, the voice line, Stop and Send; Frapp then tidies them and puts them
 * in where the cursor was. Send while it listens stops it and sends what was
 * heard.
 *
 * Its plus attaches chats, events and tasks (Paul, 2026-12-19), each from
 * its searchable sheet; they sit as chips over the words with the record the
 * thread was started from (`useAskAttachments`), as web's do.
 *
 * Send is always there, grey until there is something to send. While a
 * question is being answered it is Stop. It says why it can't send (`unmet`)
 * when it is pressed, as a greyed button does.
 */
export function AskField({
  field,
  value,
  onChange,
  onSend,
  onStop,
  unmet,
  attach,
  attachKinds,
}: {
  field: RefObject<TextInput | null>;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** Stops the question being answered; null while there is none. */
  onStop: (() => void) | null;
  /** Why Send can't send now, or null. Empty words grey it with no reason. */
  unmet: string | null;
  /** What goes with the question, and the plus that adds to it. */
  attach: AskAttachments;
  /** What the plus offers (`useAskAttachKinds`). */
  attachKinds: readonly AskAttachedKind[];
}) {
  const [picking, setPicking] = useState<AskAttachedKind | null>(null);
  const { anchor, show: say, node: reason } = useHoverWord();
  const photos = attach.photos;
  useFailureToast(photos.failure, {
    track: "ask-field: photo not uploaded",
    retry: photos.retryFailed,
  });
  const photoPick = useAskPhotoPick(photos, sayRefused);
  // Send waits on a photo still going up, or one that didn't (#8327), and
  // on photos still coming from the library or camera.
  const waiting =
    unmet ??
    photos.unmet ??
    (photoPick.pending ? ASK_ATTACH_COPY.photoUploading : null);
  holdHoverWord(waiting);
  const cleanDictation = useCleanDictation();
  const voice = useFieldDictation({
    value,
    setValue: onChange,
    max: ASK_QUESTION_MAX_LENGTH,
    clean: cleanDictation,
  });
  const phase = voice.dictation.phase;
  const dictating = phase !== "idle";
  // A pick's photos landing on the field bring the keyboard up for the
  // question that goes with them, as in the chat composer (#8354).
  useFocusWhenPicked(photoPick.landed, field, !dictating);
  const afterSend = useSettle();
  const send = () => {
    afterSend.start();
    voice.sent();
    onSend();
  };
  const heardSend = useSendWhenHeard({ voice, target: null, send });
  const written = value.trim().length > 0;
  // While it listens, Send is ready: it stops and sends what was heard.
  const blocked = waiting !== null || (!dictating && !written);

  const dictates =
    voice.dictation.available && voice.roomLeft > 0
      ? dictationPlace(value)
      : null;
  const dictate = () => {
    // The field lets go first, so the keyboard goes with it.
    field.current?.blur();
    voice.start();
  };

  return (
    <>
      <DropFoot
        testID="ask-field"
        asFrapp
        over={
          <>
            {/* Why a try ended short, once it is over. */}
            {!dictating && voice.dictation.notice !== null ? (
              <View style={[dropParts.line, styles.notice]}>
                <DictationOver
                  notice={voice.dictation.notice}
                  fullText={DICTATION_COPY.notice.full}
                  onDismiss={voice.dictation.dismiss}
                />
              </View>
            ) : null}
            <AskFieldPhotos photos={photos} pending={photoPick.coming} />
            {attach.chips.length > 0 ? (
              <View style={[dropParts.card, styles.chips]}>
                <AskAttachedChips
                  chips={attach.chips}
                  onRemove={attach.remove}
                />
              </View>
            ) : null}
            {dictating ? (
              <DictationHeard
                live={voice.dictation.live}
                before={voice.around.before}
                after={voice.around.after}
                tidying={phase === "cleaning"}
              />
            ) : null}
          </>
        }
        start={
          dictating ? (
            <Round
              testID="ask-cancel"
              label={DICTATION_COPY.cancel}
              symbol={anatomy.glyph.stop}
              onPress={heardSend.cancel}
            />
          ) : undefined
        }
        lead={
          dictating ? null : (
            <AskAttachPlus
              kinds={attachKinds}
              full={attach.full}
              photosFull={photos.full}
              onDictate={dictates === "plus" ? dictate : null}
              onChoose={setPicking}
              onPhoto={(source) => {
                void photoPick.pick(source).then(sayRefused);
              }}
            />
          )
        }
        tail={
          !dictating && dictates === "well" ? (
            <DictationMic
              testID="ask-mic"
              onPress={() => {
                if (afterSend.settled()) dictate();
              }}
            />
          ) : null
        }
        after={
          // Speaking the next question comes first: its own stop, then this.
          onStop && phase === "listening" ? (
            <DictationStop onPress={voice.dictation.finish} />
          ) : onStop ? (
            <SendButton
              testID="ask-stop"
              label={ASK_COPY.stop}
              glyph="stop"
              onPress={onStop}
            />
          ) : (
            <>
              {phase === "listening" ? (
                <DictationStop onPress={voice.dictation.finish} />
              ) : null}
              <View ref={anchor} collapsable={false}>
                <SendButton
                  label={ASK_COPY.send}
                  ready={!blocked}
                  why={waiting}
                  onPress={() => {
                    if (waiting !== null) say(waiting);
                    else if (dictating) heardSend.hold();
                    else if (!blocked) send();
                  }}
                />
                {waiting === null ? null : reason}
              </View>
            </>
          )
        }
      >
        {phase === "listening" ? (
          <DictationLevel live={voice.dictation.live} />
        ) : dictating ? null : (
          <DropWords
            field={field}
            value={value}
            empty={value.length === 0}
            onChangeText={onChange}
            onSelectionChange={(event) =>
              voice.noteSelection(event.nativeEvent.selection)
            }
            placeholder={ASK_COPY.placeholder}
            maxLength={ASK_QUESTION_MAX_LENGTH}
          />
        )}
      </DropFoot>
      <AskAttachSheet
        kind={picking}
        attach={attach}
        onClose={() => setPicking(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  notice: { marginBottom: space[2] },
  chips: { marginBottom: space[2] },
});
