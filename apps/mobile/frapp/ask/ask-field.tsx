import { type RefObject, useState } from "react";
import { StyleSheet, Text, type TextInput, View } from "react-native";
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
import {
  color,
  composerAnatomy as anatomy,
  radius,
  space,
  text,
} from "@repo/theme/phone";
import {
  DictationControl,
  DictationHeard,
  DictationLevel,
  DictationOver,
  DictationStop,
} from "../ui/dictation";
import { holdHoverWord, useHoverWord } from "../ui/hover-word";
import { SendButton } from "../ui/send-button";
import { WriteBox } from "../ui/write-box";
import {
  AskAttachedChips,
  AskAttachPlus,
  AskFieldPhotos,
  AskAttachSheet,
  type AskAttachments,
} from "./ask-attach";
import { useAskPhotoPick } from "./ask-photos";
import { clearFailure, errorToast } from "../ui/toast";
import { useFailureToast } from "../ui/failure-toast";

const PHOTO_REFUSED = "ask-field: photo refused";

/** Why the library or camera refused a pick, or `null` for one it took. */
function sayRefused(line: string | null) {
  if (line) errorToast({ line, track: PHOTO_REFUSED });
  else clearFailure(PHOTO_REFUSED);
}

/**
 * Frapp Intelligence's one field on the phone (R11Start, R11Answer): a
 * question or a request, typed or said in one place. Web's
 * `frapp/ask/ask-field.tsx` mirrored, less the mic (web has none). One row
 * at the screen's foot, as every chat's is, on a new thread too. It grows
 * with what is typed, up to the field's tallest. Return is a new line, as in every phone's chat; Send
 * sends. No mark leads it (Paul, 2026-12-19: "get this star out").
 *
 * Dictation (#5276) is the chat composer's, from the same parts: the mic
 * before Send; while it listens, the words heard over cancel, the voice
 * line, Stop and Send; Frapp then tidies them and puts them in where the
 * cursor was. Send while it listens stops it and sends what was heard.
 *
 * Its plus attaches chats, events and tasks (Paul, 2026-12-19), each from
 * its searchable sheet; they sit as chips at the top of the box with the
 * record the screen's ⋯ opened it on (`useAskAttachments`), as web's do.
 *
 * Send is greyed with its reason while it can't send (`unmet`): a question
 * still being answered (R15Ask: "Send is greyed"). A press on it then says
 * why, as a greyed button does.
 *
 * Under the box, one muted line says answers can be wrong (#7739). Its
 * owner's foot spaces the two.
 */
export function AskField({
  field,
  value,
  onChange,
  onSend,
  unmet,
  attach,
  attachKinds,
}: {
  field: RefObject<TextInput | null>;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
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
  const send = () => {
    voice.sent();
    onSend();
  };
  const heardSend = useSendWhenHeard({ voice, target: null, send });
  // While it listens, Send is ready: it stops and sends what was heard.
  const blocked = waiting !== null || (!dictating && value.trim().length === 0);

  const sendButton = (
    <View key="send" ref={anchor} collapsable={false}>
      <SendButton
        label={ASK_COPY.send}
        ready={!blocked}
        why={waiting}
        glyph="send"
        onPress={() => {
          if (waiting !== null) say(waiting);
          else if (dictating) heardSend.hold();
          else if (!blocked) send();
        }}
      />
      {reason}
    </View>
  );
  // Why a try ended short, over the box once it is over.
  const notice = dictating ? null : voice.dictation.notice;
  return (
    <>
      {notice !== null ? (
        <DictationOver
          notice={notice}
          fullText={DICTATION_COPY.notice.full}
          onDismiss={voice.dictation.dismiss}
        />
      ) : null}
      <View style={styles.floor}>
        <WriteBox
          field={field}
          layout="row"
          value={value}
          onChange={onChange}
          onSelectionChange={voice.noteSelection}
          placeholder={ASK_COPY.placeholder}
          label={ASK_COPY.placeholder}
          maxLength={ASK_QUESTION_MAX_LENGTH}
          plus={
            <AskAttachPlus
              kinds={attachKinds}
              full={attach.full}
              photosFull={photos.full}
              onChoose={setPicking}
              onPhoto={(source) => {
                void photoPick.pick(source).then(sayRefused);
              }}
            />
          }
          top={
            attach.chips.length > 0 ||
            photos.chips.length > 0 ||
            photoPick.pending ? (
              <View style={styles.top}>
                <AskAttachedChips
                  chips={attach.chips}
                  onRemove={attach.remove}
                />
                <AskFieldPhotos photos={photos} pending={photoPick.pending} />
              </View>
            ) : null
          }
          mic={
            voice.dictation.available ? (
              <DictationControl
                testID="ask-mic"
                label={DICTATION_COPY.dictate}
                glyph={anatomy.glyph.mic}
                onPress={() => {
                  // The field lets go first, so the keyboard goes with it.
                  field.current?.blur();
                  voice.start();
                }}
              />
            ) : null
          }
          send={sendButton}
          dictating={
            dictating
              ? {
                  heard: (
                    <DictationHeard
                      live={voice.dictation.live}
                      before={voice.around.before}
                      after={voice.around.after}
                      tidying={phase === "cleaning"}
                      fit="box"
                    />
                  ),
                  tools: [
                    <DictationControl
                      key="cancel"
                      testID="ask-cancel"
                      label={DICTATION_COPY.cancel}
                      glyph={anatomy.glyph.stop}
                      onPress={heardSend.cancel}
                    />,
                    phase === "listening" ? (
                      <DictationLevel key="level" live={voice.dictation.live} />
                    ) : (
                      <View key="level" style={styles.fill} />
                    ),
                    phase === "listening" ? (
                      <DictationStop
                        key="stop"
                        label={DICTATION_COPY.stop}
                        onPress={voice.dictation.finish}
                      />
                    ) : null,
                    sendButton,
                  ],
                }
              : null
          }
        />
      </View>
      <Text style={styles.disclaimer}>{ASK_COPY.disclaimer}</Text>
      <AskAttachSheet
        kind={picking}
        attach={attach}
        onClose={() => setPicking(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  disclaimer: { ...text("meta"), color: color.textMuted, textAlign: "center" },
  // The thread scrolls behind the box, whose own fill is see-through.
  floor: { borderRadius: radius.composer, backgroundColor: color.ground },
  fill: { flex: 1, minHeight: space[1] },
  top: { gap: space[1.5] },
  note: { ...text("meta"), color: color.textMuted },
});
