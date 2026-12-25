import { useEffect, useRef, useState } from "react";
import {
  type LayoutChangeEvent,
  StyleSheet,
  type TextInput,
  View,
} from "react-native";
import { composerModel } from "@repo/chat-core/composer-model";
import {
  composerTargetKey,
  type ComposerTarget,
} from "@repo/chat-core/composer-target";
import { type AskPostInComposer } from "@repo/hooks";
import { type ComposerSendLater } from "@repo/hooks/composer-send-later";
import {
  type ComposerToasts,
  useComposerSend,
  useComposerState,
} from "@repo/hooks/use-composer";
import { useCleanDictation } from "@repo/hooks/use-ask-dictation";
import { plusCreateRows } from "@repo/chat-core/plus-menu";
import {
  ASK_DICTATION_MAX_LENGTH,
  askMentionQuestion,
  CHAT_MESSAGE_CONTENT_MAX_LENGTH,
  type AskAccess,
  type DraftPicks,
  type MentionPick,
  type MentionRolePick,
  COMPOSER_CARD_WORDS,
} from "@repo/validation";
import { composerAnatomy as anatomy } from "../theme";
import { dismissToast, errorToast } from "../ui/toast";
import type { Box } from "../ui/beside";
import { WhenMenu, type WhenStep } from "../ui/when-menu";
import { SEND_LATER_TIMES } from "./when-times";
import { useFocusWhenPicked } from "@/lib/photo-pick";
import { DICTATION_COPY } from "@/lib/dictation/dictation-words";
import {
  dictationCleanup,
  useFieldDictation,
} from "@/lib/dictation/use-field-dictation";
import { useSendWhenHeard } from "@/lib/dictation/use-send-when-heard";
import { useClearedOnSend } from "@/lib/use-cleared-on-send";
import type { ComposerAttach } from "./composer-attach";
import { DictationHeard, DictationLevel, DictationStop } from "../ui/dictation";
import { MentionList } from "./mention-list";
import { useFieldChips } from "./field-chips";
import { useFootFloat } from "./screen-channel";
import { ComposerUploads } from "./composer-uploads";
import { WaitingCard } from "./composer-card";
import { ComposerQuote } from "./composer-quote";
import { composerQuote } from "@repo/chat-core/composer-quote";
import { WaitingGif } from "./composer-gif";
import type { WaitingCardWarn } from "@repo/hooks/use-event-reach";
import {
  composerCardKey,
  composerCardThing,
} from "@repo/chat-core/composer-card";
import { type ComposerMentions, useMentionList } from "./use-mention-list";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { ComposerBox, ComposerFoot } from "./composer-box";
import { ComposerField, useFieldShape } from "./composer-field";
import { ComposerOver } from "./composer-strips";
import {
  CameraTool,
  CancelTool,
  MicTool,
  SendTool,
  useComposerPlus,
} from "./composer-tools";

/**
 * What dictation needs from the screen (#7628): what the words are for (the
 * channel, and the thread's first message in a thread), so words heard for
 * one draft never land in another; and whether they go to Frapp
 * Intelligence to be tidied, which a direct conversation's never do (#5826).
 */
export type ComposerDictation = { key: string; tidy: boolean };

/**
 * `@Frapp` where this composer writes (#4713, 3E9 #7370): whether the
 * member has Ask, and, in a channel, how to ask. A channel's Send asks a
 * message naming `@Frapp` instead of posting it, for a member with Ask;
 * without `send` (a thread's reply) there is nowhere to draw the answer, so
 * such a message is held with where to ask instead. Held while Ask isn't
 * known; ordinary words without it.
 */
export type ComposerAsk = {
  access: AskAccess;
  busy: boolean;
  send?: (question: string) => void;
  /** Without `send`: where this box is, for the line that says where to ask. */
  where?: "reply" | "new";
};

/** No chapter names read yet: `@Frapp` is read on its own. */
const NO_NAMES: readonly string[] = [];

/** What a send hands the channel: the body, and what the `@` and `+` wrote. */
export type ComposerSend = {
  /** The words, each `+` label picked as its record's token. */
  body: string;
  /** The people picked with `@` that the words still name (#3835). */
  mentionPicks: MentionPick[];
  /** The roles picked with `@` that the words still name (#7614). */
  rolePicks: MentionRolePick[];
  /** The words as typed, for the draft if the send can't be queued. */
  restoreText: string;
};

/** What the box needs for the card waiting in it (#8187). */
export type ComposerCardControls = {
  /** Who here won't see it whole, and the button that fixes it (#8279). */
  warn?: WaitingCardWarn | null;
  onEdit: () => void;
  onRemove: () => void;
  /** Sends the card with the words as its note. Rejects to keep both. */
  onSend: (note: string, mentionPicks: MentionPick[]) => Promise<void>;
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
 * web's order and words. Photos wait inside the box over the words (#8179;
 * Paul, 2026-12-17), each going up at once, grey with a ring that fills
 * as it goes, and Send waits for them, as on web; a GIF opens its own
 * sheet and sends as its own message. Poll, Event and Task follow (#7037 and #7090,
 * steps 4g2 and 4g3), by the shared `plusMenuModel`: greyed with its
 * reason, or marked "Draft" while its form keeps one, and opening its form
 * pushed over the conversation. Where a GIF is all the plus holds (a thread's reply), the
 * plus opens the picker itself rather than a menu of one, as web's does.
 *
 * `@` mentions a person or a role and `+` links an event, task or document
 * (#6996, step 4h), in a list floating over the bar (`MentionList`); the
 * picks live in the channel's draft with its words (#6844).
 *
 * A message picked to forward here (#7028, web's #6524) waits inside
 * the box over the field, with its own remove (`ComposerQuote`, #8755). The note is written in the field
 * with everything it has (`@`, `+`), a draft already there becomes it, and
 * Send forwards the two together; it can go with no note at all. A forward
 * carries no photos or GIF, so the plus steps aside while one waits, and
 * photos already waiting are kept and drawn again after. While it is on
 * its way the field and the remove wait for the answer; one that fails
 * stays, with why over the box.
 *
 * A reply or an edit picked from a message's sheet (#6990) waits in the
 * same place, in web's words. A reply's Send carries it. An edit fills the
 * field with the message's words, each `+` link shown as its label, while
 * the draft waits underneath and comes back after; Send becomes Save. An
 * unchanged Save just closes, an emptied one stays grey and says why, and
 * one the server refuses stays open with why over the box. The plus
 * steps aside while editing, as it does for a forward.
 *
 * What shows, in what order, and what Send does is the shared composer
 * model (`@repo/chat-core/composer-model`, #7626), web's too, and every
 * size and colour is the composer's anatomy (`composerAnatomy`). What the
 * field holds and what a send does is `@repo/hooks/use-composer`, web's too.
 * This file joins them to the phone's parts; what is drawn is in
 * files of its own (#8655): the box and its place over the keyboard
 * (`composer-box.tsx`), the field (`composer-field.tsx`), the plus, camera,
 * mic and Send (`composer-tools.tsx`), and what is read over the box
 * (`composer-strips.tsx`). A grey Send takes a press and says why over the
 * box (nothing written, a photo still going up), as web's does.
 *
 * One row at rest, two while writing (#7627, Paul's shape C of
 * 2026-12-10, after Slack's phone composer): the field on top and, under
 * it, the plus at the start and the camera, the mic and Send at the end.
 * The model decides the shape (focus, more than one line, or a reply,
 * edit, forward, photos or a card waiting in the box). The
 * change is not animated, so the box never leaves its place over the
 * keyboard (#8369); the timeline is inverted, so a taller box lifts it from
 * the foot and the newest message stays where it was.
 *
 * The mic (#7628) is today's app's dictation, on the same hook
 * (`useFieldDictation`): while it listens the box is cancel, the words as
 * heard and Done; Done puts them in the field where the cursor was, tidied
 * where the screen allows (never in a direct conversation). The camera (#6503) sits beside it while
 * nothing is written and takes one photo into the box, which waits there
 * to be sent like a picked one.
 *
 * A new message's composer (#6989) says what its send still `needs`
 * (someone to send it to) once Send is pressed without it, and waits
 * `busy`, dimmed with its words still in it, while the conversation starts:
 * web's two, in web's words.
 *
 * Send later (R15Messages: "Press and hold the arrow", #4956), where
 * `sendLater` is given: holding a ready Send, for a new message or a reply,
 * opens three ready times beside it, then a day and time of the member's
 * own in the same place (`when-times.ts`), as web's clock beside Send does. What can't be
 * scheduled is held over the box with why (`sendLaterRefusal`). The words
 * and their picks clear as the request goes and Send waits for the answer;
 * they come back if it fails while the box is still empty, and a failure
 * after the composer has gone is a toast with the words
 * (`scheduleFromComposer`). The photos and a reply leave the box
 * once it is scheduled.
 *
 * A role picked from the `@` list is held by its saved id (#7614) and goes
 * with the send, the edit and a scheduled message as a role pick.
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
  onSaveEdit,
  dictation = null,
  ask = null,
  askPost = null,
  sendLater = null,
  card = null,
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
   * its words still in it: nothing can be written or sent meanwhile.
   */
  busy?: boolean;
  /** Each keystroke, for who-is-typing (a thread's). */
  onTyping?: () => void;
  /** What the plus adds (`useComposerAttach`); without it, no plus. */
  attach?: ComposerAttach | null;
  /** What waits above the field: a reply, an edit or a forward. */
  target?: ComposerTarget | null;
  /** Its remove: nothing is replied to, changed or forwarded. */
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
  /**
   * Saves the change to `target`'s message, with the people picked while
   * editing. A rejection keeps the edit open, with why.
   */
  onSaveEdit?: (
    messageId: string,
    text: string,
    mentionPicks: MentionPick[],
    rolePicks: MentionRolePick[],
  ) => Promise<void>;
  /** The mic, where the screen offers it (#7628); without it, no mic. */
  dictation?: ComposerDictation | null;
  /** `@Frapp` here (#7370); without it, `@Frapp` is ordinary words. */
  ask?: ComposerAsk | null;
  /** The answer waiting in the box, with `target` "ask". */
  askPost?: AskPostInComposer | null;
  /** Send later, where the member may schedule here. */
  sendLater?: ComposerSendLater | null;
  /**
   * The card waiting in the box (`target` "card", #8187): the pencil, the
   * X, a document's reach line, and its Send, which rejects to keep the
   * card and the words.
   */
  card?: ComposerCardControls | null;
}) {
  const field = useRef<TextInput>(null);
  const forwarding = target?.kind === "forward" ? target : null;
  // A forward goes with a note, or none, and no outbox.
  const passing = forwarding;
  const editing = target?.kind === "edit" ? target : null;
  const answer = target?.kind === "ask" ? target : null;
  const cardWaiting = target?.kind === "card" ? target.card : null;
  // A send the outbox refused: its words are back in the box, unless the
  // member has written again since. Said until the next send.
  useEffect(() => {
    if (!error) return;
    const id = errorToast({ line: error, track: "composer: send refused" });
    return () => {
      dismissToast(id);
    };
  }, [error]);
  const askNames = mentions?.spacedNames ?? NO_NAMES;
  const composer = useComposerState({
    target,
    draft,
    onDraft,
    roster: {
      members: mentions?.members ?? [],
      roles: mentions?.roles ?? [],
    },
    origins: [webAppOrigin()],
    needs,
    // Keyed by what waits: a reply staged on the message a forward was held
    // for doesn't inherit the forward's line.
    heldFor: composerTargetKey(target),
    toasts: COMPOSER_TOASTS,
  });
  const { text, edit, sending, write } = composer;
  // While a forward is out the field and its remove wait for the answer, so
  // a remove pressed then never looks like a cancel the request didn't hear,
  // and words written meanwhile aren't emptied with the note. The field waits
  // even if a reply or an edit takes its place meanwhile: the words in it are
  // the note.
  const forwardOut = sending === "forward" || askPost?.posting === true;
  // The box on screen empties with its words on a send: an iPhone can put
  // them back after the clear. An edit's words are the message's own, so one
  // opened just after a send is no copy of it.
  const { markSent, isStaleEcho, endWindow } = useClearedOnSend(
    field,
    text,
    "chat",
  );
  const editOf = editing?.messageId ?? null;
  useEffect(() => {
    if (editOf !== null) endWindow();
  }, [editOf, endWindow]);
  const list = useMentionList({
    field,
    text,
    write,
    mentions,
    draftPicks,
    onDraftPicksChange,
    edit: edit && {
      key: edit.of,
      rostered: edit.rostered,
      links: edit.links,
      people: edit.people,
      roles: edit.roles,
    },
    // Frapp's row, where Send would ask it (#7370).
    offersAsk:
      Boolean(ask?.send) &&
      ask?.access === "yes" &&
      !editing &&
      !passing &&
      !answer,
  });
  // Dictation (#7628): what the words are for, so a channel, thread, reply
  // or edit changed mid-dictation drops them; one go is capped by what the
  // cleanup takes, as well as by the message.
  const cleanDictation = useCleanDictation();
  const dictationTarget = `${dictation?.key ?? ""}|${composer.targetKey}`;
  const voice = useFieldDictation({
    value: text,
    setValue: write,
    max: CHAT_MESSAGE_CONTENT_MAX_LENGTH,
    cap: ASK_DICTATION_MAX_LENGTH,
    clean: dictationCleanup(dictation?.tidy ?? false, cleanDictation),
    target: dictationTarget,
  });
  const phase = voice.dictation.phase;
  const dictating = phase !== "idle";
  // A shot Android stranded behind the camera comes back to the box as
  // the composer opens: only where the member can write (#6503).
  const recoverShot = attach?.recoverShot ?? null;
  useEffect(() => {
    recoverShot?.();
  }, [recoverShot]);
  // The box's shape follows the field (#7627).
  const shape = useFieldShape(text, dictating);
  // The list floats over the messages (`useFootFloat`).
  const listOpen = list.open && !dictating;
  const floatOver = useFootFloat();
  useEffect(() => () => floatOver(0), [floatOver]);
  // Photos wait in the box, kept while editing or forwarding and drawn
  // again after; the model leaves them out of an edit or a forward.
  const staged = attach?.photos ?? [];
  // Said in an error toast by `usePhotoNotices`, whichever screen is open.
  const failedPhotos = staged.filter((photo) => photo.status === "failed");
  // The library or camera is open, or its photos are still coming: one
  // tile holds their place, and Send waits for them as for one going up.
  const picking = attach?.picking === true;
  // The forms' rows, by the shared model, as web's composer builds them.
  // Shown only where the model says the plus may add.
  const create = attach?.create ?? null;
  const formRows = create
    ? plusCreateRows(create.context, {
        replying: target?.kind === "reply",
        // Photos still coming count: a card never goes with photos.
        photosStaged: staged.length + (picking ? 1 : 0),
        cardWaiting: cardWaiting ? composerCardThing(cardWaiting) : null,
      })
    : [];
  const model = composerModel({
    text,
    files: staged.length + (picking ? 1 : 0),
    uploading: picking || staged.some((photo) => photo.status === "uploading"),
    failed: failedPhotos.map(() => ({ photo: true })),
    target: target?.kind ?? null,
    // The phone's form is a screen over the conversation, so the box is
    // never seen while its card is being edited.
    cardEditing: false,
    hold,
    needs,
    needsSaid: composer.needsSaid,
    canSend: canSend && !composer.scheduleOut,
    busy,
    sending: askPost?.posting ? "post" : sending,
    asking:
      Boolean(ask?.send) &&
      ask?.access === "yes" &&
      !answer &&
      askMentionQuestion(text, askNames) !== null,
    warned: Boolean(answer && askPost?.warned),
    held: composer.held,
    said: composer.said,
    dragging: false,
    adds: {
      photos: Boolean(attach?.pickPhotos),
      gif: attach?.gif?.off === null,
      forms: formRows.length,
    },
    focused: shape.focused && !dictating,
    multiline: shape.multiline,
    stacks: true,
    offers: {
      mic: dictation !== null && voice.dictation.available,
      camera: Boolean(attach?.takePhoto),
    },
    dictation:
      phase === "listening"
        ? "listening"
        : phase === "cleaning"
          ? "tidying"
          : "idle",
    roomLeft: voice.roomLeft,
    dictated: voice.dictation.notice !== null,
  });
  // The picks the words still write, drawn as the chips the message will;
  // a locked field draws its own words, muted as it always is.
  const fieldWords = useFieldChips(
    text,
    model.fieldLocked ? [] : list.chipsIn(text),
    mentions,
  );
  const photos = model.wordsOnly ? [] : staged;
  // A pick's photos landing in the box bring the keyboard up (#8354).
  useFocusWhenPicked(
    attach?.landed ?? 0,
    field,
    !model.fieldLocked && !dictating,
  );
  // Reply or Edit brings it up too, as on web (#8755). Each pick is a target
  // of its own, so one picked again on the message already waiting counts.
  const started =
    target?.kind === "reply" || target?.kind === "edit" ? target : null;
  useEffect(() => {
    if (started) field.current?.focus();
  }, [started]);
  const plus = useComposerPlus({
    model,
    attach,
    forms: formRows,
    cardWaiting,
    onGif: () => composer.say(null),
  });

  // Send while dictation listens or tidies stops it and sends the words once
  // they land, for what the words were for (the channel and the reply or
  // edit): dictation dropped by a change of either sends nothing.
  const heardSend = useSendWhenHeard({
    voice,
    target: dictationTarget,
    send: () => send(),
  });
  const { send, laterShown, scheduleAt } = useComposerSend(composer, {
    model,
    picks: list,
    files: {
      count: staged.length,
      uploading: staged.some(
        (photo) => photo.status === "uploading" || !photo.attachment,
      ),
      failedUpload: failedPhotos.length > 0,
      ready: staged.flatMap((photo) =>
        photo.attachment ? [photo.attachment] : [],
      ),
      take: () => attach?.tray.take() ?? [],
      putBack: (taken) => attach?.tray.putBack(taken),
      waitingNow: () => attach?.tray.waitingNow() ?? 0,
    },
    names: askNames,
    ask: ask && {
      access: ask.access,
      asks: Boolean(ask.send),
      busy: ask.busy,
      where: ask.where ?? "reply",
    },
    onAsk: ask?.send,
    askPost,
    holdsLongEdit: true,
    onHeldPress: dictating ? heardSend.hold : null,
    onGo: () => {
      voice.sent();
      markSent();
    },
    onSend: ({ body, mentionPicks, rolePicks, words }) =>
      onSend({ body, mentionPicks, rolePicks, restoreText: words }),
    onSaveEdit,
    onSendCard: card?.onSend,
    onForward,
    onCancelTarget: () => onCancelTarget?.(),
    sendLater,
  });
  const [later, setLater] = useState<WhenStep>(null);
  // Where Send stood as it was held: the times open beside it.
  const [laterAt, setLaterAt] = useState<Box | null>(null);
  // Its times go with it (the box was sent or emptied meanwhile), except
  // the day and time while a schedule from it is out.
  if (!laterShown && later === "times") setLater(null);
  const takePhoto = attach?.takePhoto ?? null;
  const boxParts = {
    plus: plus.button,
    field: (
      <ComposerField
        key="field"
        field={field}
        words={text}
        drawn={fieldWords}
        label={placeholder}
        placeholder={
          cardWaiting ? COMPOSER_CARD_WORDS.placeholder : placeholder
        }
        list={list.fieldProps}
        shape={shape}
        stacked={model.shape === "stacked"}
        locked={model.fieldLocked}
        busy={busy}
        isStaleEcho={isStaleEcho}
        onWords={(body) => {
          if (body && !editing) onTyping?.();
        }}
        onSelection={voice.noteSelection}
      />
    ),
    camera: takePhoto ? (
      <CameraTool
        key="camera"
        off={attach?.cameraOff ?? null}
        onPress={takePhoto}
      />
    ) : null,
    mic: (
      <MicTool
        key="mic"
        onPress={() => {
          // The field lets go first, so its blur reaches everything that
          // follows its focus (the box's shape, the `@` list), whether or
          // not dictation then starts (a refused microphone doesn't).
          field.current?.blur();
          voice.start();
        }}
      />
    ),
    cancel: <CancelTool key="cancel" onPress={heardSend.cancel} />,
    heard: (
      <DictationHeard
        key="heard"
        live={voice.dictation.live}
        before={voice.around.before}
        after={voice.around.after}
        tidying={phase === "cleaning"}
      />
    ),
    level: <DictationLevel key="level" live={voice.dictation.live} />,
    stop: (
      <DictationStop
        key="stop"
        label={DICTATION_COPY.stop}
        onPress={voice.dictation.finish}
      />
    ),
    send: (
      <SendTool
        key="send"
        send={model.send}
        onPress={send}
        onHold={
          laterShown
            ? (box) => {
                setLaterAt(box);
                setLater("times");
              }
            : null
        }
      />
    ),
  };
  const waitingPicture = cardWaiting?.face.picture;
  const waitingCard =
    model.card && cardWaiting ? (
      waitingPicture ? (
        <WaitingGif
          key="card"
          card={cardWaiting}
          picture={waitingPicture}
          popKey={composerCardKey(cardWaiting)}
          sending={sending === "forward"}
          onLand={() => field.current?.focus()}
          onChange={plus.changeGif}
          onRemove={() => card?.onRemove()}
        />
      ) : (
        <WaitingCard
          key="card"
          card={cardWaiting}
          popKey={composerCardKey(cardWaiting)}
          sending={sending === "forward"}
          // As on web, the words field is ready for its message.
          onLand={() => field.current?.focus()}
          warn={card?.warn ?? null}
          onEdit={() => card?.onEdit()}
          onRemove={() => card?.onRemove()}
        />
      )
    ) : null;
  const quote =
    model.quote && target && target.kind !== "card" ? (
      <ComposerQuote
        key="quote"
        quote={composerQuote(target)}
        notes={target.kind === "ask" ? (askPost?.lines ?? []) : []}
        // Its remove waits while its own forward or post is out.
        waits={forwardOut && (passing !== null || answer !== null)}
        onRemove={() => {
          composer.hold(null);
          onCancelTarget?.();
        }}
      />
    ) : null;
  const uploads =
    model.uploads && attach ? (
      <ComposerUploads
        key="uploads"
        photos={photos}
        pending={picking && !model.wordsOnly}
        edge={waitingCard || quote ? "box" : "box-top"}
        onRemove={attach.removePhoto}
        onRetry={attach.retryPhoto}
      />
    ) : null;
  return (
    <ComposerFoot testID="composer">
      <View pointerEvents="box-none" style={styles.stack}>
        <ComposerOver
          model={model}
          dictated={{
            notice: dictating ? null : voice.dictation.notice,
            fullText:
              voice.fullBy === "cap"
                ? DICTATION_COPY.notice.fullDictation
                : DICTATION_COPY.notice.fullMessage,
            onDismiss: voice.dictation.dismiss,
          }}
        />
        {/* The @ and + list stands on the box, in the foot's flow so it
            stays inside the foot's bounds (a list drawn outside them can't
            be scrolled on Android), but it floats over the messages: the
            conversation leaves it out of their room, so its rows coming and
            going never move them, and the box never moves (#8369). */}
        {/* Always there, so its height reaches the conversation in the same
            layout pass as the foot's when the list opens or closes: closed,
            it is empty and gives back the gap the stack puts under it. */}
        <View
          onLayout={(event: LayoutChangeEvent) => {
            const height = Math.ceil(event.nativeEvent.layout.height);
            floatOver(height > 0 ? height + anatomy.lines : 0);
          }}
          style={listOpen ? undefined : styles.listShut}
          testID="composer-list-over"
        >
          {listOpen ? (
            <MentionList
              rows={list.rows}
              mentions={mentions}
              onPick={list.pick}
            />
          ) : null}
        </View>
        <ComposerBox
          model={model}
          parts={boxParts}
          quote={quote}
          card={waitingCard}
          uploads={uploads}
        />
      </View>
      {plus.opened}
      {sendLater ? (
        <WhenMenu
          step={later}
          onStep={setLater}
          beside={laterAt}
          times={SEND_LATER_TIMES}
          onPick={scheduleAt}
        />
      ) : null}
    </ComposerFoot>
  );
}

const COMPOSER_TOASTS: ComposerToasts = {
  show: (line, track, retry) => errorToast({ line, track, retry }),
  dismiss: dismissToast,
  schedule: (line, { lasting }) =>
    errorToast({ line, track: "composer: schedule failed", lasting }),
};

const styles = StyleSheet.create({
  stack: { gap: anatomy.lines },
  // The closed list takes no room: it gives back the gap above the box.
  listShut: { marginBottom: -anatomy.lines },
});
