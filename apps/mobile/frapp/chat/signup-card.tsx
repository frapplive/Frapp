import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { isCardClosed } from "@repo/chat-core/card-closing";
import { cardExportFilenamePrefix } from "@repo/chat-core/form-responses";
import type { PendingPollPicks } from "@repo/chat-core/polls";
import {
  canExportSignup,
  castSignupClaim,
  headcountAnswerPayload,
  headcountNotePayload,
  isHeadcountSignup,
  SIGNUP_CLAIM_ACTION_TYPE,
  signupCardEyebrow,
  signupCardFooter,
  signupDeadlineLine,
  signupExportRows,
  signupHoldersLine,
  signupSlotAction,
  signupSlotPercent,
  signupSlotSpoken,
  signupSlotStatus,
  tallySignups,
  type PendingHeadcount,
  type SignupPayload,
} from "@repo/chat-core/signups";
import type { ChatMessage } from "@repo/chat-core/types";
import { useMyPermissions, useNow } from "@repo/hooks";
import {
  can,
  SIGNUP_ANSWER_NOTE_MAX_LENGTH,
  MORE_CARD_WORDS,
} from "@repo/validation";
import { shareCsv } from "@/lib/chat/share-csv";
import { color, radius, space, text } from "../theme";
import { emojiText } from "../ui/emoji";
import { TextField } from "../ui/field";
import {
  CardLine,
  CardLink,
  CardShell,
  CardTitle,
  CardType,
} from "../ui/message-card";
import { Symbol } from "../ui/symbol";
import { errorToast } from "../ui/toast";
import type { RowKit } from "./row-kit";

/**
 * A sign-up sheet in a conversation (`kind: "signup"`, #3926), today's
 * phone card in the new look (R6Cards): each slot a row a tap takes or
 * gives up, drawn as a poll's option is, its count at the end, a bar for a
 * slot with a limit, and who holds it named on one line under it. A
 * headcount draws its two answers, Going and Can't make it, the same way,
 * with an optional note on the viewer's own answer.
 *
 * Reading, counting, the words and the claim a tap sends are
 * `@repo/chat-core/signups`, the rules today's cards on web and the phone
 * share. A claim isn't drawn ahead of the server, which answers with the row
 * (`kit.act`); two quick taps build on each other (`castSignupClaim`). The
 * API refuses one that lost the last spot (409), which the conversation's
 * toast says. Nobody claims on a closed card, a message still sending, or
 * where nothing may be answered (`kit.act` is `null`).
 *
 * Export (#3926 step 4) is its creator's or a `channels:manage` holder's
 * once anyone has signed up: the list goes to the share sheet as a CSV.
 * Closing one early is the press-and-hold sheet's Close sign-ups
 * (`closableCardKind`, #7590), which asks first in today's words.
 */
export function SignupCard({
  message,
  payload,
  kit,
}: {
  message: ChatMessage;
  payload: SignupPayload;
  kit: RowKit;
}) {
  const now = useNow();
  const pending = useRef<PendingPollPicks | null>(null);
  const pendingAnswer = useRef<PendingHeadcount | null>(null);
  const canManage = can(
    "channels:manage",
    useMyPermissions().data?.permissions as readonly string[] | undefined,
  );
  // The note being typed, or `null` while the field is shut.
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const { viewerId, act } = kit;
  const tally = tallySignups(message, payload, viewerId);
  const closed = isCardClosed(payload, now);
  const headcount = isHeadcountSignup(payload);
  const canClaim =
    message._status === "confirmed" && !!viewerId && !closed && act !== null;
  const nameOf = (userId: string) =>
    kit.nameOf(userId) || MORE_CARD_WORDS.aMember;
  const deadline = signupDeadlineLine(payload, now);
  const showExport =
    tally.people > 0 && canExportSignup(message, viewerId, canManage);
  const myNote = viewerId ? (tally.notes[viewerId] ?? "") : "";

  const claim = (slotId: string) => {
    if (!canClaim) return;
    act(
      message,
      SIGNUP_CLAIM_ACTION_TYPE,
      headcount
        ? headcountAnswerPayload(tally, viewerId, pendingAnswer, slotId)
        : castSignupClaim(payload, tally, pending, slotId),
    );
  };
  const saveNote = () => {
    if (noteDraft === null) return;
    const next = headcountNotePayload(
      tally,
      viewerId,
      pendingAnswer,
      noteDraft,
    );
    setNoteDraft(null);
    if (!canClaim || !next) return;
    act(message, SIGNUP_CLAIM_ACTION_TYPE, next);
  };
  const exportList = async () => {
    if (exporting) return;
    setExporting(true);
    const shared = await shareCsv(
      signupExportRows(message, payload, nameOf),
      cardExportFilenamePrefix("signup", payload.title),
      MORE_CARD_WORDS.exportTitle,
    );
    setExporting(false);
    if (!shared) errorToast({ line: MORE_CARD_WORDS.exportFailed });
  };

  return (
    <CardShell>
      <CardType>{signupCardEyebrow(payload, tally, now)}</CardType>
      <CardTitle text={payload.title} />
      {payload.note ? (
        <CardLine>{emojiText(payload.note, "meta")}</CardLine>
      ) : null}
      <View style={styles.slots}>
        {payload.slots.map((slot) => {
          const action = signupSlotAction(slot, tally);
          const disabled = !canClaim || action.full;
          const percent = signupSlotPercent(slot, tally);
          const holders = signupHoldersLine(
            tally.bySlot[slot.id] ?? [],
            viewerId,
            nameOf,
            3,
            tally.notes,
          );
          return (
            <Pressable
              key={slot.id}
              testID="signup-slot"
              accessibilityRole="button"
              accessibilityLabel={`${action.label}: ${slot.label}`}
              accessibilityValue={{ text: signupSlotSpoken(slot, tally) }}
              accessibilityState={{ selected: action.held, disabled }}
              disabled={disabled}
              onPress={() => claim(slot.id)}
              style={({ pressed }) => [
                styles.slot,
                pressed && styles.slotPressed,
              ]}
            >
              <View style={styles.slotLine}>
                <View style={styles.slotLabel}>
                  <Text
                    style={[
                      styles.label,
                      action.held && styles.labelHeld,
                      (action.full || closed) &&
                        !action.held &&
                        styles.labelOff,
                    ]}
                  >
                    {emojiText(slot.label, "label")}
                  </Text>
                  {action.held ? <Symbol name="check" size="small" /> : null}
                </View>
                <Text style={styles.count}>
                  {signupSlotStatus(slot, tally)}
                </Text>
              </View>
              {percent !== null ? (
                <View style={styles.track}>
                  <View
                    testID={action.held ? "signup-bar-mine" : "signup-bar"}
                    style={[
                      styles.fill,
                      action.held ? styles.fillMine : styles.fillOther,
                      { width: `${percent}%` },
                    ]}
                  />
                </View>
              ) : null}
              {holders ? (
                <Text numberOfLines={2} style={styles.holders}>
                  {holders}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {headcount && canClaim && tally.mine.length > 0 ? (
        noteDraft === null ? (
          <View style={styles.link}>
            <CardLink
              label={
                myNote ? MORE_CARD_WORDS.editNote : MORE_CARD_WORDS.addNote
              }
              onPress={() => setNoteDraft(myNote)}
            />
          </View>
        ) : (
          <View style={styles.note}>
            <View style={styles.noteField}>
              <TextField
                size="small"
                autoFocus
                value={noteDraft}
                onChangeText={setNoteDraft}
                onSubmitEditing={saveNote}
                maxLength={SIGNUP_ANSWER_NOTE_MAX_LENGTH}
                placeholder={MORE_CARD_WORDS.notePlaceholder}
                accessibilityLabel={MORE_CARD_WORDS.noteLabel}
                returnKeyType="done"
              />
            </View>
            <CardLink label={MORE_CARD_WORDS.saveNote} onPress={saveNote} />
          </View>
        )
      ) : null}
      <CardLine>
        {signupCardFooter(payload, tally)}
        {deadline ? ` · ${deadline}` : ""}
      </CardLine>
      {showExport ? (
        <View style={styles.link}>
          <CardLink
            label={
              exporting ? MORE_CARD_WORDS.exporting : MORE_CARD_WORDS.exportList
            }
            onPress={() => void exportList()}
            hint={MORE_CARD_WORDS.exportHint}
          />
        </View>
      ) : null}
    </CardShell>
  );
}

const styles = StyleSheet.create({
  // The poll's options (`poll-card.tsx`): each row pulled out by its own
  // padding, so its words line up with the title while a press has room.
  slots: { marginVertical: space[1.5] },
  slot: {
    gap: space[1],
    marginHorizontal: -space[2],
    paddingHorizontal: space[2],
    paddingVertical: space[1],
    borderRadius: radius.chip,
  },
  slotPressed: { backgroundColor: color.fillActive },
  slotLine: { flexDirection: "row", alignItems: "center", gap: space[2.5] },
  slotLabel: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
  },
  label: { ...text("label"), color: color.text, flexShrink: 1 },
  labelHeld: text("label", "semibold"),
  // A full slot, or any on a closed card, the viewer doesn't hold.
  labelOff: { color: color.textFaint },
  count: {
    ...text("label"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  track: {
    height: space[1],
    overflow: "hidden",
    borderRadius: radius.bar,
    backgroundColor: color.fillActive,
  },
  fill: { height: "100%", borderRadius: radius.bar },
  fillMine: { backgroundColor: color.text },
  fillOther: { backgroundColor: color.controlMark },
  holders: { ...text("meta"), color: color.textMuted },
  link: { marginBottom: space[1], flexDirection: "row" },
  note: {
    marginBottom: space[1.5],
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
  },
  noteField: { flex: 1, minWidth: 0 },
});
