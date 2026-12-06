import { useRef } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  COMPOSER_WORDS,
  type DraftPicks,
  type MentionPick,
} from "@repo/validation";
import { color, radius, size, space, text } from "../theme";
import { useAccent } from "../ui/provider";
import { Symbol } from "../ui/symbol";
import { MentionList } from "./mention-list";
import { type ComposerMentions, useMentionList } from "./use-mention-list";

/** What a send hands the channel: the body, and what the `@` and `+` wrote. */
export type ComposerSend = {
  /** The words, each `+` label picked as its record's token. */
  body: string;
  /** The people picked with `@` that the words still name (#3835). */
  mentionPicks: MentionPick[];
  /** The words as typed, for the draft if the send can't be queued. */
  restoreText: string;
};

/**
 * The one-row composer on the phone (#6851, the phone's half of
 * R6Composer): the field, growing to a few lines, and Send, greyed while
 * there is nothing to send. The draft is the channel's own
 * (`useChatChannel().draft`), so it survives leaving and coming back.
 *
 * Offline it stays open: a message goes to the outbox and is sent when the
 * connection is back (realtime-resilience rule 6). A thread's reply has no
 * outbox, so there the screen passes `hold`: the line says why, and Send
 * waits while the field still takes words (web's `hold`).
 *
 * `@` mentions a person or a role and `+` links an event, task or document
 * (#6996, step 4h), in a list floating over the bar (`MentionList`); the
 * picks live in the channel's draft with its words (#6844). The plus comes
 * in its own step (4g).
 */
export function Composer({
  placeholder,
  draft,
  onDraft,
  onSend,
  canSend,
  error,
  mentions,
  draftPicks,
  onDraftPicksChange,
  hold = null,
  onTyping,
}: {
  /** "Message # Brothers". */
  placeholder: string;
  draft: string;
  onDraft: (body: string) => void;
  /** Sends the draft; the channel's hook empties it once queued. */
  onSend: (send: ComposerSend) => void;
  /** False until chat is ready on this phone (the viewer resolving). */
  canSend: boolean;
  /** A send the outbox refused, in plain words. */
  error: string | null;
  /** Who `@` offers here (`useComposerMentions`). */
  mentions: ComposerMentions | null | undefined;
  /** The draft's `@` and `+` picks, kept with its words. */
  draftPicks?: DraftPicks;
  onDraftPicksChange?: (change: (held: DraftPicks) => DraftPicks) => void;
  /** Why Send waits (a thread's reply, offline), or `null`. */
  hold?: string | null;
  /** Each keystroke, for who-is-typing (a thread's). */
  onTyping?: () => void;
}) {
  const accent = useAccent();
  const field = useRef<TextInput>(null);
  const list = useMentionList({
    field,
    text: draft,
    write: onDraft,
    mentions,
    draftPicks,
    onDraftPicksChange,
  });
  const send = () => {
    // As web's: the words trimmed, then each `+` label as its token.
    const shown = draft.trim();
    onSend({
      body: list.bodyFor(shown),
      mentionPicks: list.picksFor(shown),
      restoreText: shown,
    });
    list.clearPicks();
  };
  const empty = draft.trim().length === 0;
  const ready = canSend && !empty && !hold;
  return (
    <View style={styles.wrap}>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {hold ? (
        <Text accessibilityRole="alert" style={styles.hold}>
          {hold}
        </Text>
      ) : null}
      {list.open ? (
        <MentionList rows={list.rows} mentions={mentions} onPick={list.pick} />
      ) : null}
      <View style={styles.bar}>
        <TextInput
          ref={field}
          value={draft}
          {...list.fieldProps}
          onChangeText={(body) => {
            list.fieldProps.onChangeText(body);
            if (body) onTyping?.();
          }}
          placeholder={placeholder}
          placeholderTextColor={color.textFaint}
          accessibilityLabel={placeholder}
          multiline
          style={styles.field}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={COMPOSER_WORDS.send}
          accessibilityHint={empty ? COMPOSER_WORDS.nothingToSend : undefined}
          accessibilityState={{ disabled: !ready }}
          disabled={!ready}
          onPress={send}
          style={[
            styles.send,
            { backgroundColor: ready ? accent.primary : color.fillField },
          ]}
        >
          <Symbol
            name="message"
            size="small"
            tint={ready ? accent.onPrimary : color.textOff}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: size.screenInset,
    paddingTop: space[1.5],
    paddingBottom: space[2],
    gap: space[1],
  },
  error: { ...text("small"), color: color.bad },
  hold: { ...text("small"), color: color.textMuted },
  bar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: space[2],
    minHeight: size.composer,
    paddingLeft: size.controlInset,
    paddingRight: space[1.5],
    paddingVertical: space[1.5],
    borderRadius: radius.field,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.fieldEdge,
    backgroundColor: color.pane,
  },
  field: {
    flex: 1,
    ...text("body"),
    color: color.text,
    maxHeight: size.fieldArea,
    paddingVertical: space[1.5],
  },
  send: {
    width: size.controlSmall,
    height: size.controlSmall,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
