import { useEffect, useRef, useState } from "react";
import {
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { forwardFailureBody } from "@repo/hooks/forward-destinations";
import {
  apiTextLength,
  CHAT_MESSAGE_CONTENT_MAX_LENGTH,
  COMPOSER_WORDS,
  tooLongRefusal,
  type DraftPicks,
  type MentionPick,
} from "@repo/validation";
import { color, opacity, radius, size, space, text } from "../theme";
import { IconButton } from "../ui/button";
import { emojiText } from "../ui/emoji";
import { Menu, type MenuEntry, type MenuPoint } from "../ui/menu";
import { useAccent } from "../ui/provider";
import { Symbol } from "../ui/symbol";
import { touchReach } from "../ui/touch";
import type { ComposerAttach } from "./composer-attach";
import { GifPicker } from "./gif-picker";
import { MentionList } from "./mention-list";
import { StagedPhotos } from "./staged-photos";
import { type ComposerMentions, useMentionList } from "./use-mention-list";

const PLUS_REACH = touchReach(size.controlSmall, { width: size.controlSmall });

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
 * What waits above the field, as web's `ComposerTarget`: a message picked
 * to forward here (#7028), named by who wrote it, where they can be named,
 * and its one line (`forwardTargetLine`). Reply and Edit join it with
 * #6990.
 */
export type ComposerTarget = {
  kind: "forward";
  messageId: string;
  name: string | null;
  text: string;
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
 * The plus at the field's start (#6995, step 4g; R6Phones, "The plus,
 * pressed") opens a small menu over it, not a sheet: Photo and GIF, in
 * web's order and words. Photos wait above the field, going up at once,
 * and Send waits for them, as on web; a GIF opens its own sheet and sends
 * as its own message. Poll, Event and Task join the menu with their forms
 * (4g2).
 *
 * `@` mentions a person or a role and `+` links an event, task or document
 * (#6996, step 4h), in a list floating over the bar (`MentionList`); the
 * picks live in the channel's draft with its words (#6844).
 *
 * A message picked to forward here (#7028, web's #6524) waits in a strip
 * above the field, with its own remove. The note is written in the field
 * with everything it has (`@`, `+`), a draft already there becomes it, and
 * Send forwards the two together; it can go with no note at all. A forward
 * carries no photos or GIF, so the plus steps aside while one waits, and
 * photos already waiting are kept and drawn again after. While it is on
 * its way the field and the remove wait for the answer; one that fails
 * stays, with why under the strip.
 *
 * A new message's composer (#6989) says what its send still `needs`
 * (someone to send it to) once Send is pressed without it, and waits
 * `busy`, dimmed with its words still in it, while the conversation starts:
 * web's two, in web's words.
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
  needs = null,
  busy = false,
  onTyping,
  attach = null,
  target = null,
  onCancelTarget,
  onForward,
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
  /**
   * What a send still needs that the member can give (someone to send it
   * to, in a new message). Send is grey, and a press says it over the box.
   */
  needs?: string | null;
  /**
   * The send is on its way and the box waits for it, dimmed in place with
   * its words still in it (P4.2): nothing can be written or sent meanwhile.
   */
  busy?: boolean;
  /** Each keystroke, for who-is-typing (a thread's). */
  onTyping?: () => void;
  /** What the plus adds (`useComposerAttach`); without it, no plus. */
  attach?: ComposerAttach | null;
  /** What waits above the field: a message to forward here. */
  target?: ComposerTarget | null;
  /** Its remove: nothing is forwarded. */
  onCancelTarget?: () => void;
  /**
   * Forwards `target`'s message here with the note written under it, which
   * may be empty. A rejection keeps both waiting, with why.
   */
  onForward?: (
    messageId: string,
    note: string,
    mentionPicks: MentionPick[],
  ) => Promise<void>;
}) {
  const accent = useAccent();
  const field = useRef<TextInput>(null);
  const forwarding = target?.kind === "forward" ? target : null;
  // Why a forward didn't go, said until the note changes or it is given
  // up; kept with the message it is about, so the next one starts clean.
  const [held, setHeld] = useState<{ of: string; line: string } | null>(null);
  const heldLine =
    held && held.of === forwarding?.messageId ? held.line : null;
  // A forward on its way: the field and the remove wait for its answer, so
  // a remove pressed then never looks like a cancel the request didn't
  // hear, and words written meanwhile aren't emptied with the note.
  const [saving, setSaving] = useState(false);
  const forwardOut = saving && forwarding !== null;
  // What waits now, for a forward's answer to read: another message can be
  // picked for this conversation while one is on its way.
  const waitingId = useRef<string | null>(null);
  const waitingNow = forwarding?.messageId ?? null;
  useEffect(() => {
    waitingId.current = waitingNow;
  }, [waitingNow]);
  const list = useMentionList({
    field,
    text: draft,
    write: (body) => {
      setHeld(null);
      onDraft(body);
    },
    mentions,
    draftPicks,
    onDraftPicksChange,
  });
  // Said over the box once Send was pressed without it, until it is met.
  const [needsSaid, setNeedsSaid] = useState(false);
  if (!needs && needsSaid) setNeedsSaid(false);
  const send = () => {
    if (busy) return;
    if (needs) {
      setNeedsSaid(true);
      return;
    }
    // As web's: the words trimmed, then each `+` label as its token.
    const shown = draft.trim();
    if (forwarding) {
      if (!onForward || saving) return;
      const of = forwarding.messageId;
      const note = list.bodyFor(shown);
      // Said here, in the API's own words for a field past its limit: its
      // refusal would read as the message itself being unforwardable.
      if (apiTextLength(note) > CHAT_MESSAGE_CONTENT_MAX_LENGTH) {
        setHeld({
          of,
          line: tooLongRefusal("your message", CHAT_MESSAGE_CONTENT_MAX_LENGTH),
        });
        return;
      }
      setHeld(null);
      setSaving(true);
      void onForward(of, note, list.picksFor(shown))
        .then(() => {
          // The note went with it. The strip goes only if it still holds
          // the message sent, never one picked while this was on its way.
          onDraft("");
          list.clearPicks();
          if (waitingId.current === of) onCancelTarget?.();
        })
        // Still waiting, with why it didn't go, in the picker's own words.
        .catch((error: unknown) =>
          setHeld({ of, line: forwardFailureBody(error) }),
        )
        .finally(() => setSaving(false));
      return;
    }
    onSend({
      body: list.bodyFor(shown),
      mentionPicks: list.picksFor(shown),
      restoreText: shown,
    });
    list.clearPicks();
  };
  const plusButton = useRef<View>(null);
  const [plusAt, setPlusAt] = useState<MenuPoint | null>(null);
  const [pickingGif, setPickingGif] = useState(false);
  // Photos and GIFs join a message only when one can be sent, and never a
  // forward.
  const takes = attach !== null && canSend && !hold && !busy && !forwarding;
  const photos = takes ? attach.photos : [];
  const gif = takes ? attach.gif : null;
  // A picker that closed because GIFs went away doesn't come back on its
  // own when they return.
  if (!gif && pickingGif) setPickingGif(false);
  // Nor does a menu whose plus went away (the send became held).
  if (!takes && plusAt) setPlusAt(null);
  const uploading = photos.some((photo) => photo.status === "uploading");
  // A forward goes with or without a note.
  const empty =
    !forwarding && draft.trim().length === 0 && photos.length === 0;
  const ready =
    canSend && !empty && !hold && !needs && !uploading && !busy && !saving;
  const reason =
    hold ??
    needs ??
    (empty
      ? COMPOSER_WORDS.nothingToSend
      : uploading
        ? COMPOSER_WORDS.stillUploading
        : undefined);
  // A press on a grey Send says what it needs; any other grey Send is off.
  const sendOff = !ready && !(needs && !hold && !busy);

  const entries: MenuEntry[] = takes
    ? [
        {
          label: COMPOSER_WORDS.photo,
          icon: "photo",
          detail: attach.photoOff ?? undefined,
          disabled: attach.photoOff !== null,
          onSelect: attach.pickPhotos,
        },
        ...(gif
          ? [
              {
                label: COMPOSER_WORDS.gif,
                icon: "gif" as const,
                detail: gif.off ?? undefined,
                disabled: gif.off !== null,
                onSelect: () => setPickingGif(true),
              },
            ]
          : []),
      ]
    : [];
  // Opens upward from the plus's top left corner, so the menu stands over
  // it and the field, never under the keyboard.
  const openPlus = (event: GestureResponderEvent) => {
    const view = plusButton.current;
    if (view && typeof view.measureInWindow === "function") {
      view.measureInWindow((x, y) => setPlusAt({ x, y }));
    } else {
      setPlusAt({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
    }
  };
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
      {!hold && needs && needsSaid ? (
        <Text accessibilityRole="alert" style={styles.hold}>
          {needs}
        </Text>
      ) : null}
      {list.open ? (
        <MentionList rows={list.rows} mentions={mentions} onPick={list.pick} />
      ) : null}
      {takes ? (
        <StagedPhotos
          photos={photos}
          onRemove={attach.removePhoto}
          onRetry={attach.retryPhoto}
        />
      ) : null}
      {forwarding ? (
        <View style={styles.target} testID="composer-target">
          <View style={styles.targetWords}>
            <Text numberOfLines={1} style={styles.targetTitle}>
              {forwarding.name === null ? (
                COMPOSER_WORDS.forwarding
              ) : (
                <>
                  {COMPOSER_WORDS.forwardingFrom}{" "}
                  <Text style={styles.targetName}>
                    {emojiText(forwarding.name, "meta")}
                  </Text>
                </>
              )}
            </Text>
            <Text numberOfLines={1} style={styles.targetLine}>
              {emojiText(forwarding.text, "meta")}
            </Text>
          </View>
          {/* While it is on its way the remove waits: dimmed, out of a
              touch's and a screen reader's reach, and deaf to a press that
              gets through anyway. */}
          <View
            style={forwardOut && styles.waiting}
            pointerEvents={forwardOut ? "none" : "auto"}
            accessibilityElementsHidden={forwardOut}
            importantForAccessibility={
              forwardOut ? "no-hide-descendants" : "auto"
            }
          >
            <IconButton
              symbol="close"
              size="base"
              label={COMPOSER_WORDS.stopForwarding}
              onPress={() => {
                if (forwardOut) return;
                setHeld(null);
                onCancelTarget?.();
              }}
            />
          </View>
        </View>
      ) : null}
      {heldLine ? (
        <Text accessibilityRole="alert" style={styles.hold}>
          {heldLine}
        </Text>
      ) : null}
      <View style={[styles.bar, takes && styles.barWithPlus]}>
        {takes ? (
          <View ref={plusButton} collapsable={false}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={COMPOSER_WORDS.add}
              accessibilityState={{ expanded: plusAt !== null }}
              hitSlop={PLUS_REACH}
              onPress={openPlus}
              style={({ pressed }) => [
                styles.plus,
                (pressed || plusAt !== null) && styles.plusHeld,
              ]}
            >
              <Symbol name="plus" tint={color.textMuted} />
            </Pressable>
          </View>
        ) : null}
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
          editable={!busy && !forwardOut}
          accessibilityState={{ busy: busy || forwardOut }}
          style={[styles.field, busy && styles.fieldBusy]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={COMPOSER_WORDS.send}
          accessibilityHint={reason}
          accessibilityState={{ disabled: !ready }}
          disabled={sendOff}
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
      <Menu
        at={plusAt}
        entries={entries}
        onClose={() => setPlusAt(null)}
        side="above"
        label={COMPOSER_WORDS.add}
      />
      {gif ? (
        <GifPicker
          open={pickingGif}
          onClose={() => setPickingGif(false)}
          provider={gif.provider}
          onPick={gif.send}
        />
      ) : null}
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
  // The waiting message: a line down its side, as a quote (web's strip).
  target: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingLeft: space[1.5],
  },
  targetWords: {
    flex: 1,
    borderLeftWidth: 2,
    borderLeftColor: color.lineStrong,
    paddingLeft: space[2],
  },
  targetTitle: { ...text("meta"), color: color.textMuted },
  targetName: { ...text("meta", "semibold"), color: color.text },
  targetLine: { ...text("meta"), color: color.textFaint },
  waiting: { opacity: opacity.disabled },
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
  // The plus sits at the field's start, so the bar's inset is the send's.
  barWithPlus: { paddingLeft: space[1.5] },
  plus: {
    width: size.controlSmall,
    height: size.controlSmall,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  plusHeld: { backgroundColor: color.fillActive },
  field: {
    flex: 1,
    ...text("body"),
    color: color.text,
    maxHeight: size.fieldArea,
    paddingVertical: space[1.5],
  },
  fieldBusy: { opacity: opacity.disabled },
  send: {
    width: size.controlSmall,
    height: size.controlSmall,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
