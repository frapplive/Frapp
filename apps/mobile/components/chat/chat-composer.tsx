import { useEffect, useRef } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import type { StagedPhoto } from "@/lib/chat/use-chat-channel";
import { useCleanDictation, type MemberAvatarTint } from "@repo/hooks";
import {
  activeTaskMentionQuery,
  ASK_COPY,
  ASK_DICTATION_MAX_LENGTH,
  CHAT_MESSAGE_CONTENT_MAX_LENGTH,
  draftWithTaskPick,
  taskPickLabel,
  type MentionCandidate,
  type MentionPick,
  type TaskMentionPick,
  withoutObjectReplacement,
} from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import { tint, typeRole, useFrappTheme } from "@/lib/theme";
import {
  DICTATION_COPY,
  DictationDone,
  DictationHeard,
  DictationListening,
  DictationMic,
  DictationNotice,
  DictationOriginal,
  DictationTidying,
  DICTATION_MIC_SIZE,
  FieldControl,
} from "@/components/dictation/dictation-controls";
import { useFieldDictation } from "@/components/dictation/use-field-dictation";
import {
  CameraLineGlyph,
  CloseGlyph,
  RetryGlyph,
} from "@/components/control-glyphs";
import {
  MentionPicker,
  mentionPickFor,
  useMentionPicker,
  type MentionRoleRow,
} from "./mention-picker";
import { TaskMentionPicker } from "./task-mention-picker";
import {
  activeSlashQuery,
  SlashCommandPicker,
} from "./slash-command-picker";
import type {
  PlusMenuCommand,
  PlusMenuModel,
} from "@repo/chat-core/plus-menu";
import { ON_MEDIA_DISC, ON_MEDIA_INK } from "./on-media";
import { useClearedOnSend } from "@/lib/use-cleared-on-send";
import {
  type ChapterBranding,
  useChapterBranding,
} from "@/lib/chapter-branding";

/**
 * The s05 composer (`canvas-screens.dc.html:186-189`).
 *
 * The board draws a 44pt input between a 38pt attach button and a 38pt send
 * button, above a top hairline. The buttons here take the 44pt touch floor
 * instead (components.md §2), and one line of input measures exactly that
 * height, so the three share a top and a bottom edge until the draft wraps
 * (`INPUT_LINE_HEIGHT`).
 *
 * **Send lights up when there is something to send.** It paints the chapter's
 * solid accent (`accentPrimary` under `accentOnPrimary`, the pairing the chat
 * cards and a poll's chosen option use), and nothing sendable draws it in the
 * attach button's neutral recipe instead. A faded accent read as a muddy
 * square rather than "not yet", and two different accent recipes sat side by
 * side in the thread.
 *
 * The attach affordance used to be omitted here. The docblock said why — the
 * upload endpoint existed (`POST /v1/channels/{id}/upload-url`) but a picker,
 * progress and failure states were their own surface, and a disabled button
 * that never becomes enabled reads as a bug. That surface is now built
 * (`lib/chat/attachment-upload.ts`), so the button is real, and the three
 * states it needed are the ones handled below: picking (spinner in place of
 * the glyph while the system sheet is up), refused (the hint line, in the
 * error tone), and staged.
 *
 * **Staged photos are pictures, not filenames.** The tray above the input
 * draws each photo the member picked as a square thumbnail from the file on
 * the phone, the moment the picker closes. Its upload runs in the background:
 * an uploading photo draws faded (the pending rule, components.md §10: gray
 * until sent, no spinner, nothing moves), a ready one at full strength, and a
 * failed one dimmed under a try-again glyph the member taps. Send never waits
 * on the tray (`send` in `use-chat-channel.ts`).
 *
 * **Reply and Edit stage above the input** (#2775) as one strip, `context`:
 * "Replying to <name>" with the parent's preview, or "Editing message". The
 * strip is the member's only sign that the next send is not an ordinary
 * message, so it always carries a cancel. While editing, the send control
 * saves the edit and says so to a screen reader, and the caller withholds the
 * attach control, since an edit changes text only.
 *
 * **Choosing Reply or Edit puts the caret in the input** (2026-11-07). The
 * strip alone left the keyboard down, so an edit took a second tap on a box
 * that looked idle, and testers read it as slow to open. While editing, the
 * input sets the message's own line height and grows to `EDIT_MAX_LINES`
 * before it scrolls: a long message squeezed into the drafting box's five
 * tight lines read as shrunk, and the member could not see what they were
 * changing.
 *
 * **`@` opens a member picker** above the input, as web's composer does: the
 * members whose name holds what follows the `@`, from `mentionCandidates`,
 * then the roles this member may ping, from `mentionRoles` (2026-11-06).
 * Picking one writes `@` and their label (`mentionPickLabel` in
 * `@repo/validation`: the name as written, "Jane Doe", when it reads back whole) in place of what was typed, so the body is the plain text
 * a typed handle would be and the server resolves it as one. A space, or moving
 * the caret out of the handle, closes it; with no member matching it says so,
 * as web's does.
 *
 * **`+` opens a task picker** in the same place (#6485,
 * `spec/behavior/chat/README.md` § Mentioning a task, an event or a document): a `+` at the start or
 * after a space, then nothing yet or a letter (`activeTaskMentionQuery`), so
 * `+1`, `2 + 2` and `C++` type as they always did. Picking a task writes `+`
 * and its title into the draft and hands the pick up (`onPickTask`); the send
 * swaps each label still whole for the task's token. Only where the parent
 * says the chapter has Tasks on (`taskMentions`).
 *
 * **Frapp is in that list for a member with Ask** (`ask`, #4713), as its
 * first row (#5476; the order is `mentionPickerRows`'s), with the crest and
 * "Only you see the answer". A message that names `@Frapp` is a question for Frapp
 * and is never posted (`components/ask/ask-in-channel.tsx`); the screen
 * decides that on Send, and while the draft names it the send button is
 * called "Send to Frapp Intelligence" and the screen says above the composer that only the
 * member will see it.
 *
 * **A long press on Send schedules the message** (`onSchedule`, #4956), as
 * Slack's phone app does: it opens Schedule message, and a screen reader gets
 * the same as a "Schedule message" action on Send. While the member has
 * messages scheduled in the channel, a line above the input says how many and
 * when the next goes (`scheduled`), and opens their list.
 *
 * This is a plain `TextInput`, deliberately. `BottomSheetTextInput` is mandatory
 * only *inside* a gorhom sheet (`spec/ui/mobile/patterns.md` § Bottom sheets);
 * the thread is a full route, so a plain input is correct and a sheet input
 * would break outside its host.
 */

/** What the next send does besides posting: answer a message, or save an edit. */
export interface ComposerContext {
  kind: "reply" | "edit";
  /** The strip's first line: `Replying to <name>` or `Editing message`. */
  title: string;
  /** One line of what is being replied to or edited, or `null` for none. */
  preview: string | null;
  onCancel: () => void;
}

/** The strip's cancel, spoken. */
function composerCancelLabel(kind: ComposerContext["kind"]): string {
  return kind === "reply" ? "Cancel reply" : "Cancel edit";
}

export interface ChatComposerProps {
  value: string;
  onChangeText: (next: string) => void;
  onSend: () => void;
  /** False while the runtime has no identity, or while offline. */
  canSend: boolean;
  placeholder: string;
  /** Status line above the input — a disabled reason, or a send failure. */
  disabledHint?: string | null;
  /** `error` paints the hint in `semantic.destructive`. Defaults to muted. */
  hintTone?: "muted" | "error";
  /** Photos staged for the next send, each uploading, ready or failed. */
  photos?: StagedPhoto[];
  /**
   * Opens the + sheet (#3865, trimmed in #5772: Photo, GIF, Poll, Event,
   * Task), which says itself what can't be used and why. Omit to render no + at all, as
   * while editing, rather than an inert one.
   */
  onOpenPlus?: () => void;
  /**
   * What the + says to a screen reader, where it opens something narrower
   * than the full sheet: a message thread's + opens the GIF picker (#4657).
   */
  plusLabel?: string;
  /**
   * Holds the + dark, still visible, where nothing it offers can work: a
   * channel the member can't post in. The reason rides `disabledHint`.
   */
  plusDisabled?: boolean;
  onRemovePhoto?: (key: string) => void;
  onRetryPhoto?: (key: string) => void;
  /** The system photo sheet is up; the attach control shows a spinner and locks. */
  isPicking?: boolean;
  /**
   * Opens the phone's camera for one photo, which lands in the tray like a
   * library pick (#6464; Paul's picks of 2026-12-01: in the field beside the
   * mic, and the shot waits for a caption and Send). Shown only while the
   * field is empty, as WhatsApp's is, so it costs no room once someone types.
   * Omit where photos can't be added (an edit, a thread).
   */
  onCamera?: () => void;
  /**
   * Holds the camera greyed, still visible: offline (the connection pill
   * says why) or the tray full (ten photos in view say it themselves).
   */
  cameraDisabled?: boolean;
  /** A staged reply or an edit in progress; `null` for an ordinary send. */
  context?: ComposerContext | null;
  /**
   * Who `@` offers: the chapter roster, as web's picker reads it. `undefined`
   * while it loads, which offers nothing rather than "No matching members".
   */
  mentionCandidates?: readonly MentionCandidate[];
  /** A member's photo for their picker row; without it, initials. */
  avatarFor?: (userId: string) => string | null;
  /** A member's initials paint for their picker row (#3860). */
  avatarTintFor?: (userId: string) => MemberAvatarTint;
  /**
   * The roles `@` offers after the members (`GET /v1/channels/mention-roles`),
   * each saying whether this member may ping it. `undefined` while it loads,
   * which offers members only.
   */
  mentionRoles?: readonly MentionRoleRow[];
  /**
   * A member picked from the `@` list (#3835): who, and the label written
   * for them. The parent sends it beside the body, so the pick reaches that
   * member or nobody even if the roster changes before it lands.
   */
  onPickMember?: (pick: MentionPick) => void;
  /**
   * Whether `+` opens the task picker (#6485): the chapter has Tasks on.
   * False offers nothing, and `+` is only a character.
   */
  taskMentions?: boolean;
  /**
   * A task picked from the `+` list, and the label written for it. The parent
   * swaps that label for the task's token on send (`withTaskPicksApplied`).
   */
  onPickTask?: (pick: TaskMentionPick) => void;
  /**
   * The labels already picked into this text (`useComposerStaging`'s
   * `taskPickLabels`): a `+` starting one is that pick, so typing on after it
   * never reopens the list.
   */
  taskPickLabels?: readonly string[];
  /**
   * A member with Ask, in a composer that can ask from where it is (#4713):
   * `@` offers Frapp. `naming` is true while the draft names `@Frapp`, so
   * Send will ask instead of posting. Null or absent for everyone else.
   */
  ask?: { naming: boolean } | null;
  /**
   * Opens Schedule message (#4956), from a long press on Send or a screen
   * reader's "Schedule message" action. Omit where nothing can be scheduled
   * (an edit, a channel the member can't post in).
   */
  onSchedule?: () => void;
  /**
   * The line above the input while the member has messages scheduled here:
   * its words, how many didn't send, and what a tap on it opens. `null` for
   * none.
   */
  scheduled?: { label: string; failed: number; onOpen: () => void } | null;
  /**
   * What dictation's words are for, such as the channel's id (#5772). When it
   * changes, a dictation in progress is dropped, so a channel switched in
   * place never gets words heard for another.
   */
  dictationTarget?: string | null;
  /**
   * Whether dictated words go to Frapp Intelligence to be tidied. False lands them as
   * the phone heard them: in a DM or group DM, which Frapp Intelligence never reads
   * (privacy policy, Frapp Intelligence), and until the channel is known.
   */
  tidyDictation?: boolean;
  /**
   * Plus-menu model for the docked `/` slash-command picker. Omit while
   * editing or when the composer cannot invoke channel actions.
   */
  slashCommandModel?: PlusMenuModel;
  /** Called when a member picks a command from the `/` slash-command picker. */
  onPickSlashCommand?: (command: PlusMenuCommand) => void;
}

/** Dictation's cleanup where nothing may reach Frapp Intelligence: the words as heard. */
const KEEP_AS_HEARD = async (): Promise<string | null> => null;
/** No task picked yet: one shared empty list, so the default never changes identity. */
const NO_LABELS: readonly string[] = [];

export function ChatComposer({
  value,
  onChangeText,
  onSend,
  canSend,
  placeholder,
  disabledHint,
  hintTone = "muted",
  photos = [],
  onOpenPlus,
  plusLabel = "Add a photo, poll, event and more",
  plusDisabled = false,
  onRemovePhoto,
  onRetryPhoto,
  isPicking = false,
  onCamera,
  cameraDisabled = false,
  context = null,
  mentionCandidates,
  avatarFor,
  avatarTintFor,
  mentionRoles,
  onPickMember,
  taskMentions = false,
  onPickTask,
  taskPickLabels = NO_LABELS,
  ask = null,
  onSchedule,
  scheduled = null,
  dictationTarget = null,
  tidyDictation = false,
  slashCommandModel,
  onPickSlashCommand,
}: ChatComposerProps) {
  const { tokens } = useFrappTheme();
  const brand = useChapterBranding();
  const styles = createStyles(tokens, brand);
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const inputRef = useRef<TextInput>(null);
  const contextKind = context?.kind ?? null;
  const isEditing = contextKind === "edit";
  const inputLineHeight = isEditing
    ? messageLineHeight(tokens)
    : INPUT_LINE_HEIGHT;
  const mention = useMentionPicker(
    inputRef,
    value,
    onChangeText,
    mentionCandidates,
    mentionRoles,
    ask !== null,
  );
  // The `+` task search, only while the `@` list isn't open: a `+` query
  // can't hold an `@`, so the two never claim the same caret anyway.
  const taskQuery =
    taskMentions && !mention.open && mention.typingCaret !== null
      ? activeTaskMentionQuery(value, mention.typingCaret, taskPickLabels)
      : null;
  const sendClear = useClearedOnSend(inputRef, value, "chat");
  // An edit opened just after a send is the member's own typing: nothing in
  // it is the box's leftover copy of what was sent.
  const endSendWindow = sendClear.endWindow;
  useEffect(() => {
    if (isEditing) endSendWindow();
  }, [isEditing, endSendWindow]);

  // Dictation (#5772, Ask's own from #5276): talk, tap Done, and the words
  // land in the box to read and send. Tidied only where the composer says so:
  // never in a DM or group DM, whose words Frapp Intelligence never receives.
  const cleanDictation = useCleanDictation();
  const field = useFieldDictation({
    value,
    setValue: onChangeText,
    max: CHAT_MESSAGE_CONTENT_MAX_LENGTH,
    // One go is capped by what the cleanup takes, as well as by the message.
    cap: ASK_DICTATION_MAX_LENGTH,
    clean: tidyDictation ? cleanDictation : KEEP_AS_HEARD,
    // Words heard for one draft never land in another: a channel switch in
    // place, or a reply or edit opened mid-dictation, drops them.
    target: `${dictationTarget ?? ""}|${contextKind ?? ""}`,
  });
  const { dictation, original, roomLeft } = field;
  const listening = dictation.phase === "listening";
  const tidying = dictation.phase === "cleaning";
  const canDictate = dictation.available && canSend && roomLeft > 0;
  // The camera sits beside the mic only while the field is empty (#6464).
  const showCamera = !!onCamera && canSend && !isEditing && value === "";
  const canUseCamera = showCamera && !cameraDisabled && !isPicking;
  const fieldTools = (canDictate ? 1 : 0) + (showCamera ? 1 : 0);
  // Reply and Edit are both "type now": open the keyboard with the strip.
  // Keyed on the kind, so it runs when one starts, not on every keystroke.
  // While dictation listens or tidies the box is swapped out, so the focus
  // waits for it to come back.
  const dictating = listening || tidying;
  useEffect(() => {
    if (contextKind && !dictating) inputRef.current?.focus();
  }, [contextKind, dictating]);

  // An empty or whitespace-only body is not a send — unless a photo is
  // staged. A photo-only message is a real message, uploaded or still
  // uploading, and gating it on the text alone would strand it with the send
  // button greyed out and no way to explain why. A body that is only U+FFFC,
  // the placeholder a keyboard leaves for a sticker it couldn't insert, is
  // empty too: the server saves it as spaces and refuses it (#4346).
  const isSendable =
    canSend &&
    !tidying &&
    (withoutObjectReplacement(value).trim().length > 0 || photos.length > 0);

  // The sheet greys what can't work this second and says why, so the + itself
  // only waits for the photo library it opened and for the chat runtime.
  const canOpenPlus = !!onOpenPlus && !plusDisabled && !isPicking && canSend;
  // Scheduling saves no edit, so an edit doesn't offer it. A draft naming
  // `@Frapp` does: the sheet says it can't be scheduled, where a long press
  // that fell through to Send would ask Frapp on release.
  const canSchedule = !!onSchedule && isSendable && !isEditing;

  return (
    <View style={styles.wrapper}>
      {disabledHint ? (
        <Text
          // Announced rather than silently painted: a send failure is the one
          // hint a member must not miss, and colour alone would not reach a
          // screen reader.
          accessibilityLiveRegion="polite"
          style={hintTone === "error" ? styles.hintError : styles.hint}
        >
          {disabledHint}
        </Text>
      ) : null}

      {scheduled ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            scheduled.failed > 0
              ? `${scheduled.label}, ${scheduled.failed} not sent`
              : scheduled.label
          }
          accessibilityHint="Opens your scheduled messages."
          hitSlop={{ top: 8, bottom: 8 }}
          onPress={scheduled.onOpen}
          style={({ pressed }) => [
            styles.scheduled,
            pressed ? styles.pressed : null,
          ]}
        >
          <ScheduledGlyph color={tokens.color.text.mutedForeground} />
          <Text numberOfLines={1} style={styles.scheduledText}>
            {scheduled.label}
            {scheduled.failed > 0 ? (
              <Text style={styles.scheduledFailed}>
                {` · ${scheduled.failed} not sent`}
              </Text>
            ) : null}
          </Text>
        </Pressable>
      ) : null}

      {context ? (
        <View style={styles.context}>
          <View style={styles.contextText}>
            <Text numberOfLines={1} style={styles.contextTitle}>
              {context.title}
            </Text>
            {context.preview ? (
              <Text numberOfLines={1} style={styles.contextPreview}>
                {context.preview}
              </Text>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={composerCancelLabel(context.kind)}
            hitSlop={14}
            onPress={context.onCancel}
            style={({ pressed }) => [
              styles.chipRemove,
              pressed ? styles.pressed : null,
            ]}
          >
            <CloseGlyph color={tokens.color.text.muted} size={16} />
          </Pressable>
        </View>
      ) : null}

      {photos.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.tray}
        >
          {photos.map((photo, index) => {
            const label = `Photo ${index + 1} of ${photos.length}`;
            return (
              <View key={photo.key} style={styles.thumb}>
                <Pressable
                  accessibilityRole={
                    photo.status === "failed" ? "button" : "image"
                  }
                  accessibilityLabel={
                    photo.status === "failed"
                      ? `${label}, didn't upload. Try again`
                      : photo.status === "uploading"
                        ? `${label}, uploading`
                        : label
                  }
                  disabled={photo.status !== "failed"}
                  onPress={() => onRetryPhoto?.(photo.key)}
                  style={styles.thumbFill}
                >
                  <Image
                    source={{ uri: photo.previewUri }}
                    resizeMode="cover"
                    style={[
                      styles.thumbFill,
                      photo.status !== "ready" ? styles.thumbPending : null,
                    ]}
                  />
                  {photo.status === "failed" ? (
                    <View style={styles.thumbFailed}>
                      <RetryGlyph
                        color={tokens.color.semantic.destructive}
                        size={22}
                      />
                    </View>
                  ) : null}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${label.toLowerCase()}`}
                  // 24 + 10 each side reaches the 44pt floor (§2), all of it
                  // inside the thumb, where Android delivers touches.
                  hitSlop={10}
                  onPress={() => onRemovePhoto?.(photo.key)}
                  style={({ pressed }) => [
                    styles.thumbRemove,
                    pressed ? styles.pressed : null,
                  ]}
                >
                  <CloseGlyph color={ON_MEDIA_INK} size={14} />
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      ) : null}

      {mention.open ? (
        <MentionPicker
          avatarFor={avatarFor}
          avatarTintFor={avatarTintFor}
          suggestions={mention.suggestions}
          onPick={(entry) => {
            mention.pick(entry.label);
            const pick = mentionPickFor(entry);
            if (pick) onPickMember?.(pick);
          }}
        />
      ) : null}

      {taskQuery ? (
        <TaskMentionPicker
          query={taskQuery.query}
          onPick={(option) => {
            const pick: TaskMentionPick = {
              task_id: option.id,
              label: taskPickLabel(option.title),
            };
            const next = draftWithTaskPick(value, taskQuery, pick);
            mention.write(next.text, next.caret);
            onPickTask?.(pick);
          }}
        />
      ) : null}

      {slashCommandModel &&
      onPickSlashCommand &&
      !isEditing &&
      !mention.open &&
      !taskQuery &&
      activeSlashQuery(value) !== null ? (
        <SlashCommandPicker
          model={slashCommandModel}
          query={activeSlashQuery(value)!}
          onPick={(command) => {
            onChangeText("");
            onPickSlashCommand(command);
          }}
        />
      ) : null}

      {listening ? <DictationHeard live={dictation.live} /> : null}
      {dictation.notice !== null && dictation.phase === "idle" ? (
        <DictationNotice
          failure={dictation.notice}
          onDismiss={dictation.dismiss}
          fullText={
            field.fullBy === "cap"
              ? DICTATION_COPY.notice.fullDictation
              : DICTATION_COPY.notice.fullMessage
          }
        />
      ) : null}
      {original !== null && dictation.phase === "idle" ? (
        <DictationOriginal
          onPress={() => {
            field.restoreOriginal();
          }}
        />
      ) : null}

      <View style={styles.row}>
        {onOpenPlus ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={plusLabel}
            accessibilityState={{ disabled: !canOpenPlus, busy: isPicking }}
            disabled={!canOpenPlus}
            onPress={onOpenPlus}
            style={({ pressed }) => [
              styles.attach,
              !canOpenPlus ? styles.attachDisabled : null,
              pressed ? styles.pressed : null,
            ]}
          >
            {isPicking ? (
              <ActivityIndicator
                accessibilityLabel="Choosing photos"
                color={tokens.color.text.muted}
                size="small"
              />
            ) : (
              <Text style={styles.attachGlyph}>+</Text>
            )}
          </Pressable>
        ) : null}

        {listening || tidying ? (
          <View
            style={[
              styles.box,
              styles.dictating,
              listening
                ? {
                    borderColor: brand.accent,
                    backgroundColor: tint(brand.accent),
                  }
                : null,
            ]}
          >
            {listening ? (
              <DictationListening
                live={dictation.live}
                onCancel={dictation.cancel}
                accent={brand.accent}
              />
            ) : (
              <DictationTidying live={dictation.live} />
            )}
          </View>
        ) : (
          // The box, not the input, draws the border and the top and bottom
          // padding, so the input's own frame is whole lines: past the cap it
          // scrolls inside that frame and no line shows half-cut in a padding
          // band above it. The side padding stays on the input, which doesn't
          // scroll sideways, so only the two thin bands are outside it, and a
          // tap on one still focuses it while the member can type.
          <Pressable
            accessible={false}
            importantForAccessibility="no"
            onPress={canSend ? () => inputRef.current?.focus() : undefined}
            style={[
              styles.box,
              styles.field,
              isEditing ? styles.fieldEditing : null,
            ]}
          >
            <TextInput
              ref={inputRef}
              accessibilityLabel={placeholder}
              editable={canSend}
              multiline
              onChangeText={(next) => {
                if (sendClear.isStaleEcho(next)) return;
                mention.onChangeText(next);
              }}
              onSelectionChange={mention.onSelectionChange}
              onFocus={mention.onFocus}
              onBlur={mention.onBlur}
              placeholder={placeholder}
              placeholderTextColor={tokens.color.text.muted}
              style={[
                styles.input,
                fieldTools > 0
                  ? {
                      paddingRight:
                        fieldTools * DICTATION_MIC_SIZE + tokens.spacing.sm,
                    }
                  : null,
                {
                  lineHeight: inputLineHeight,
                  // The OS text size scales the line, so the cap counts
                  // scaled lines. Empty, it is one line: an empty input is
                  // measured by its placeholder, and a long channel name must
                  // not open the box two lines tall.
                  maxHeight: inputMaxHeight(
                    inputLineHeight * fontScale,
                    value === ""
                      ? 1
                      : isEditing
                        ? EDIT_MAX_LINES
                        : DRAFT_MAX_LINES,
                    windowHeight / 3 - (tokens.touch.minimum - inputLineHeight),
                  ),
                },
              ]}
              value={value}
            />
            {fieldTools > 0 ? (
              <View style={styles.fieldTools}>
                {showCamera && onCamera ? (
                  <FieldControl
                    disabled={!canUseCamera}
                    glyph={CameraLineGlyph}
                    label="Take a photo"
                    onPress={onCamera}
                  />
                ) : null}
                {canDictate ? (
                  <DictationMic
                    onPress={() => {
                      field.start();
                    }}
                  />
                ) : null}
              </View>
            ) : null}
          </Pressable>
        )}

        {listening ? (
          <DictationDone
            onPress={dictation.finish}
            fill={brand.accentPrimary}
            color={brand.accentOnPrimary}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              context?.kind === "edit"
                ? "Save edit"
                : ask?.naming
                  ? ASK_COPY.send_from_channel
                  : "Send message"
            }
            accessibilityHint={
              ask?.naming && context?.kind !== "edit"
                ? ASK_COPY.only_you_hint
                : undefined
            }
            accessibilityState={{ disabled: !isSendable }}
            accessibilityActions={
              canSchedule
                ? [{ name: "schedule", label: "Schedule message" }]
                : undefined
            }
            onAccessibilityAction={(event) => {
              if (event.nativeEvent.actionName === "schedule") onSchedule?.();
            }}
            disabled={!isSendable}
            onLongPress={canSchedule ? onSchedule : undefined}
            onPress={() => {
              sendClear.markSent();
              field.clearOriginal();
              dictation.dismiss();
              onSend();
            }}
            style={({ pressed }) => [
              styles.send,
              !isSendable ? styles.sendDisabled : null,
              pressed ? styles.pressed : null,
            ]}
          >
            <Text
              style={[
                styles.sendGlyph,
                !isSendable ? styles.sendGlyphDisabled : null,
              ]}
            >
              ↑
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/**
 * The scheduled line's mark: a clock, stroked like the task sheet's time
 * field (`components/tasks/due-time-field.tsx`), where web draws lucide's
 * `CalendarClock`.
 */
function ScheduledGlyph({ color }: { color: string }) {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24">
      <Circle
        cx={12}
        cy={12}
        r={8.5}
        stroke={color}
        strokeWidth={1.9}
        fill="none"
      />
      <Path
        d="M12 7.5V12l3 2"
        stroke={color}
        strokeWidth={1.9}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * The input's line height. With body type's 16/25 and 12pt of padding above
 * and below, an empty input on the first Android build measured about 75pt
 * against its 44pt buttons, with the placeholder at the top of a box that
 * looked two lines tall. 20 sits close to the font's own height, so Android
 * (with its font padding off) and iOS lay one line out the same, and it is the
 * figure the vertical padding is worked out from.
 */
const INPUT_LINE_HEIGHT = 20;
const INPUT_BORDER = 1;
/** The dictation mic's size (`DictationMic`). */

/**
 * Lines a draft shows before it scrolls. The field grows a line at a time to
 * here, as iMessage's, WhatsApp's and Slack's composers do (2026-11-30, #6371).
 */
const DRAFT_MAX_LINES = 6;
/** Lines an edit shows before it scrolls, at the message's own line height. */
const EDIT_MAX_LINES = 10;

/**
 * The input's tallest frame: `maxLines` lines, or as many whole lines as fit in
 * `room` when that is fewer, and never less than one. Whole lines, so a field
 * scrolled to its foot starts on a line's top edge rather than half-way down one.
 */
export function inputMaxHeight(
  lineHeight: number,
  maxLines: number,
  room: number,
): number {
  const fits = Math.floor(room / lineHeight);
  return Math.max(1, Math.min(maxLines, fits)) * lineHeight;
}

/** Vertical padding that keeps one line of `lineHeight` at the 44pt floor. */
function inputPaddingFor(tokens: SignetTokens, lineHeight: number): number {
  return (tokens.touch.minimum - lineHeight - 2 * INPUT_BORDER) / 2;
}

/** A message body's line height, which an edit is typed at. */
function messageLineHeight(tokens: SignetTokens): number {
  return tokens.typography.role.body.lineHeight ?? 25;
}

/** A staged photo's square: two lines of text tall, like iMessage's tray. */
const THUMB_SIZE = 64;
/** How far a thumb's remove badge sits in from its corner. */
const THUMB_BADGE_INSET = 4;

function createStyles(tokens: SignetTokens, brand: ChapterBranding) {
  // What is left of the 44pt floor once one line and the border are drawn,
  // split above and below, so a one-line input is exactly button height.
  const inputPaddingY = inputPaddingFor(tokens, INPUT_LINE_HEIGHT);
  const editPaddingY = inputPaddingFor(tokens, messageLineHeight(tokens));
  return StyleSheet.create({
    wrapper: {
      borderTopWidth: 1,
      borderTopColor: tokens.color.border.hairline,
      paddingHorizontal: tokens.spacing.lg,
      paddingTop: tokens.spacing.sm + 2,
      paddingBottom: tokens.spacing.sm + 2,
      gap: tokens.spacing.sm,
      backgroundColor: tokens.color.surface.background,
    },
    scheduled: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: tokens.spacing.xs,
    },
    scheduledText: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
      flexShrink: 1,
    },
    scheduledFailed: {
      color: tokens.color.semantic.destructiveText,
    },
    hint: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
    },
    hintError: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructive,
    },
    tray: {
      gap: tokens.spacing.xs,
    },
    thumb: {
      width: THUMB_SIZE,
      height: THUMB_SIZE,
    },
    thumbFill: {
      width: THUMB_SIZE,
      height: THUMB_SIZE,
      borderRadius: tokens.radius.control,
      overflow: "hidden",
      backgroundColor: tokens.color.surface.popover,
    },
    // Gray until sent (components.md §10): faded in place, nothing added.
    thumbPending: {
      opacity: 0.45,
    },
    thumbFailed: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: "center",
      justifyContent: "center",
    },
    // A dark disc so the × reads over any photo, light or dark.
    thumbRemove: {
      position: "absolute",
      top: THUMB_BADGE_INSET,
      right: THUMB_BADGE_INSET,
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: ON_MEDIA_DISC,
      alignItems: "center",
      justifyContent: "center",
    },
    // The quote rule a sent reply carries (`reply-quote.tsx`), so the staged
    // strip reads as the quote the message is about to show.
    context: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
      borderLeftWidth: 2,
      borderLeftColor: tokens.color.border.hairline,
      paddingLeft: tokens.spacing.sm,
    },
    contextText: {
      flex: 1,
      minWidth: 0,
    },
    contextTitle: {
      ...typeRole({
        ...tokens.typography.role.caption,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.text.mutedForeground,
    },
    contextPreview: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
    },
    // A 16pt × with 14pt of slop on each side reaches the 44pt floor (§2)
    // without making the chip taller.
    chipRemove: {
      marginLeft: "auto",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: tokens.spacing.xs,
    },
    row: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: tokens.spacing.sm,
    },
    // The field's box: border, fill and padding. One line inside it is
    // exactly the buttons' 44pt; it grows with the input and the row's
    // `flex-end` keeps + and send on its bottom line.
    box: {
      minHeight: tokens.touch.minimum,
      borderRadius: tokens.radius.control,
      borderWidth: INPUT_BORDER,
      borderColor: tokens.color.border.control,
      backgroundColor: tokens.color.surface.surface1,
      paddingHorizontal: tokens.spacing.md + 2,
      paddingTop: inputPaddingY,
      paddingBottom: inputPaddingY,
    },
    // The side padding is the input's own here (`input`), so the native
    // text view reaches the box's sides.
    field: {
      flex: 1,
      justifyContent: "center",
      paddingHorizontal: 0,
    },
    // An edit is typed at the message's own line height; the padding keeps
    // one line at the 44pt floor, so the box only grows with the text.
    fieldEditing: {
      paddingTop: editPaddingY,
      paddingBottom: editPaddingY,
    },
    // No `flex` and no top or bottom padding: the input is as tall as its lines,
    // up to the cap set where it renders (`inputMaxHeight`). It had `flex: 1`
    // from when it sat in the row itself; inside the box that pinned it at
    // the 44pt floor, so a long draft scrolled at about two lines (#6371).
    input: {
      // Explicit, not `padding: 0`: iOS gives a multiline input a default top
      // inset that only an explicit `paddingTop` replaces.
      paddingTop: 0,
      paddingBottom: 0,
      paddingHorizontal: tokens.spacing.md + 2,
      ...typeRole({
        ...tokens.typography.role.body,
        lineHeight: INPUT_LINE_HEIGHT,
      }),
      // `includeFontPadding` is Android's: off, a line is the line height and
      // no more, which the box's padding counts on.
      includeFontPadding: false,
      textAlignVertical: "top",
      color: tokens.color.text.foreground,
    },
    // 32pt centred in the one-line 44pt box, pinned to its foot as it grows.
    // Offsets count from inside the box's border.
    // The camera and the mic, inside the box's right end; the input's right
    // padding makes room for however many show.
    fieldTools: {
      position: "absolute",
      flexDirection: "row",
      right: (tokens.touch.minimum - DICTATION_MIC_SIZE) / 2 - INPUT_BORDER,
      bottom: (tokens.touch.minimum - DICTATION_MIC_SIZE) / 2 - INPUT_BORDER,
    },
    // The waveform or the pulsing words, in the box's own frame.
    dictating: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: tokens.spacing.sm,
    },
    // Deliberately NOT the accent. The accent is the send affordance on this
    // row, and two accent controls either side of the input would give the
    // screen two primary actions.
    attach: {
      width: tokens.touch.minimum,
      height: tokens.touch.minimum,
      borderRadius: tokens.radius.chipLarge,
      borderWidth: 1,
      borderColor: tokens.color.border.input,
      backgroundColor: tokens.color.surface.surface1,
      alignItems: "center",
      justifyContent: "center",
    },
    attachDisabled: {
      opacity: 0.4,
    },
    attachGlyph: {
      ...typeRole(tokens.typography.role.title),
      color: tokens.color.text.muted,
    },
    // A 1pt border in both states, so the box never shifts as the button flips
    // between them. Lit, it is painted the accent, the same as the fill, so it
    // reads as part of the fill; a lit fill that changes must change it too.
    send: {
      width: tokens.touch.minimum,
      height: tokens.touch.minimum,
      borderRadius: tokens.radius.chipLarge,
      borderWidth: 1,
      borderColor: brand.accentPrimary,
      backgroundColor: brand.accentPrimary,
      alignItems: "center",
      justifyContent: "center",
    },
    // The attach button's recipe: nothing to send is a resting control, not a
    // faded accent.
    sendDisabled: {
      borderColor: tokens.color.border.input,
      backgroundColor: tokens.color.surface.surface1,
    },
    pressed: {
      opacity: 0.7,
    },
    sendGlyph: {
      ...typeRole(tokens.typography.role.title),
      color: brand.accentOnPrimary,
    },
    sendGlyphDisabled: {
      color: tokens.color.text.muted,
    },
  });
}
