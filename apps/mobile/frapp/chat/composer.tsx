import { useEffect, useRef, useState } from "react";
import {
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { ComposerHold } from "@repo/chat-core/composer-hold";
import { composerModel } from "@repo/chat-core/composer-model";
import {
  composerTargetKey,
  editUnchanged,
  type ComposerTarget,
} from "@repo/chat-core/composer-target";
import {
  useRecordMentionLabelFor,
  useRefreshTaskMentionsAfterSend,
  type AskPostInComposer,
} from "@repo/hooks";
import {
  SCHEDULE_COPY,
  sendLaterRefusal,
} from "@repo/hooks/scheduled-message-times";
import {
  scheduleFromComposer,
  type ComposerSendLater,
} from "@repo/hooks/composer-send-later";
import { useCleanDictation } from "@repo/hooks/use-ask-dictation";
import { forwardFailure } from "@repo/hooks/forward-destinations";
import { plusCreateRows } from "@repo/chat-core/plus-menu";
import type { CreateKind } from "@repo/hooks/create-drafts";
import {
  apiTextLength,
  ASK_DICTATION_MAX_LENGTH,
  ASK_MENTION_NAME,
  ASK_POST_COPY,
  askMentionQuestion,
  askElsewhereRefusal,
  readChannelAsk,
  CHAT_MESSAGE_CONTENT_MAX_LENGTH,
  COMPOSER_WORDS,
  CREATE_CARD_WORDS,
  editMentionPicks,
  recordTokensAsLabels,
  tooLongRefusal,
  type AskAccess,
  type DraftPicks,
  type MentionPick,
  type MentionRolePick,
  type RecordMentionPick,
  COMPOSER_CARD_WORDS,
} from "@repo/validation";
import {
  color,
  composerAnatomy as anatomy,
  opacity,
  radius,
  replyAnatomy,
  size,
  space,
  text,
  useEntryPad,
  useOneEntryLine,
} from "../theme";
import { IconButton } from "../ui/button";
import { emojiText } from "../ui/emoji";
import { Glass } from "../ui/glass";
import {
  FieldPlus,
  Menu,
  type MenuEntry,
  menuParts,
  useMenuOverKeyboard,
} from "../ui/menu";
import { COMPOSER_QUIET_INK } from "../ui/on-wash";
import { SendButton } from "../ui/send-button";
import { Symbol, type SymbolName } from "../ui/symbol";
import { Face } from "../ui/face";
import { dismissToast, errorToast, toast } from "../ui/toast";
import { type Box, openBeside } from "../ui/beside";
import { WhenMenu, type WhenStep } from "../ui/when-menu";
import { SEND_LATER_TIMES } from "./when-times";
import { ScreenBottomEdge } from "@/lib/keyboard";
import { useFocusWhenPicked } from "@/lib/photo-pick";
import { DICTATION_COPY } from "@/lib/dictation/dictation-words";
import {
  dictationCleanup,
  useFieldDictation,
} from "@/lib/dictation/use-field-dictation";
import { useSendWhenHeard } from "@/lib/dictation/use-send-when-heard";
import type { ComposerAttach } from "./composer-attach";
import {
  DictationControl,
  DictationHeard,
  DictationLevel,
  DictationOver,
  DictationStop,
} from "../ui/dictation";
import { GifPicker } from "./gif-picker";
import { MentionList } from "./mention-list";
import { useFieldChips } from "./field-chips";
import { useFootFloat } from "./screen-channel";
import { ComposerUploads } from "./composer-uploads";
import { WaitingCard } from "./composer-card";
import { WaitingGif } from "./composer-gif";
import {
  composerSendFailure,
  failedSendNotice,
  type FailedSendNotice,
} from "@repo/chat-core/failed-send-notice";
import {
  failedUploadsNotice,
  type FailedUploadsNotice,
} from "@repo/chat-core/failed-uploads-notice";
import type { WaitingCardWarn } from "@repo/hooks/use-event-reach";
import {
  composerCardKey,
  composerCardFailure,
  composerCardThing,
} from "@repo/chat-core/composer-card";
import { type ComposerMentions, useMentionList } from "./use-mention-list";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";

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

/** Each form's row symbol, as web's `CREATE_ICONS`. */
const CREATE_SYMBOLS: Record<CreateKind, SymbolName> = {
  poll: "poll",
  event: "event",
  task: "task",
};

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
 * A message picked to forward here (#7028, web's #6524) waits in a strip
 * above the field, with its own remove. The note is written in the field
 * with everything it has (`@`, `+`), a draft already there becomes it, and
 * Send forwards the two together; it can go with no note at all. A forward
 * carries no photos or GIF, so the plus steps aside while one waits, and
 * photos already waiting are kept and drawn again after. While it is on
 * its way the field and the remove wait for the answer; one that fails
 * stays, with why under the strip.
 *
 * A reply or an edit picked from a message's sheet (#6990) waits in the
 * same strip, in web's words. A reply's Send carries it. An edit fills the
 * field with the message's words, each `+` link shown as its label, while
 * the draft waits underneath and comes back after; Send becomes Save. An
 * unchanged Save just closes, an emptied one stays grey and says why, and
 * one the server refuses stays open with why under the strip. The plus
 * steps aside while editing, as it does for a forward.
 *
 * What shows, in what order, and what Send does is the shared composer
 * model (`@repo/chat-core/composer-model`, #7626), web's too, and every
 * size and colour is the composer's anatomy (`composerAnatomy`): this file
 * draws them and keeps its own state. A grey Send takes a press and says
 * why over the box (nothing written, a photo still going up), as web's
 * does. The composer owns its bottom edge (`ScreenBottomEdge`): the
 * screens it sits in add no inset under it.
 *
 * One row at rest, two while writing (#7627, Paul's shape C of
 * 2026-12-10, after Slack's phone composer): the field on top and, under
 * it, the plus at the start and the camera, the mic and Send at the end.
 * The model decides the shape (focus, more than one line, a reply, edit or
 * forward over the field, or photos or a card waiting in the box); the
 * field keeps its place in one keyed row that wraps, so it never remounts and keeps its focus as the box changes. The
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
 * (`scheduleFromComposer`). The photos leave the box and a reply strip
 * goes once it is scheduled.
 *
 * A role picked from the `@` list is held by its saved id (#7614) and goes
 * with the send, the edit and a scheduled message as a role pick.
 */
/** What the box needs for the card waiting in it (#8187). */
export type ComposerCardControls = {
  /** Who here won't see it whole, and the button that fixes it (#8279). */
  warn?: WaitingCardWarn | null;
  onEdit: () => void;
  onRemove: () => void;
  /** Sends the card with the words as its note. Rejects to keep both. */
  onSend: (note: string, mentionPicks: MentionPick[]) => Promise<void>;
};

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
   * its words still in it (P4.2): nothing can be written or sent meanwhile.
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
  /** The answer waiting in the strip, with `target` "ask". */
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
  // The words go as a note with what waits: never a question for Frapp.
  const noting = passing !== null || cardWaiting !== null;
  // An edit, forward or card that didn't go says so once in an error toast
  // (#8544), with Try again where trying again can work: the card's own
  // Retry (#8187) or none when it was refused and would be again (#8279).
  // Try again presses Send, and only while the same thing still waits.
  const sendNow = useRef<() => void>(() => undefined);
  const failedSend = useRef<FailedSendNotice | null>(null);
  useEffect(() => {
    const notice = failedSendNotice(
      {
        show: (line, track, retry) => errorToast({ line, track, retry }),
        dismiss: dismissToast,
      },
      () => sendNow.current(),
    );
    // Kept after it closes: an answer may still come, to be said without
    // Try again.
    failedSend.current = notice;
    return () => notice.close();
  }, []);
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
  // Why a forward didn't go or an edit didn't save, said until the words
  // change or it is given up; kept with the message it is about, so the
  // next one starts clean.
  // Keyed by kind and message, as web keys its strip: a reply staged on the
  // message a forward failed for doesn't inherit the forward's line.
  const targetKey = target ? composerTargetKey(target) : null;
  const [held, setHeld] = useState<{ of: string; line: string } | null>(null);
  // A Send later on its way: Send and the plus wait for its answer, so the
  // photos it took can't go twice.
  const [scheduleOut, setScheduleOut] = useState(false);
  // Whether this composer is still on screen when a schedule answers.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const heldLine = held && held.of === (targetKey ?? "") ? held.line : null;
  // What a press on a grey Send said; drawn only while it is still why.
  const [said, setSaid] = useState<string | null>(null);
  // A forward or an edit on its way. While a forward is out the field and
  // its remove wait for the answer, so a remove pressed then never looks
  // like a cancel the request didn't hear, and words written meanwhile
  // aren't emptied with the note. The field waits even if a reply or an
  // edit takes the strip meanwhile: the words in it are the note.
  const [sending, setSending] = useState<"forward" | "edit" | null>(null);
  const forwardOut =
    sending === "forward" || Boolean(answer && askPost?.posting);
  // What waits now, for an answer to read: another message can be picked
  // while one is on its way.
  const waitingId = useRef<string | null>(null);
  const waitingNow = targetKey;
  useEffect(() => {
    waitingId.current = waitingNow;
    failedSend.current?.waiting(waitingNow ?? "");
  }, [waitingNow]);
  // While editing, the field holds the message being changed, each `+`
  // link shown as the label a pick writes (web's `recordTokensAsLabels`);
  // the draft waits underneath. Filled as a new edit opens, set while
  // rendering, as React's "adjusting state when a prop changes" does.
  const linkLabelFor = useRecordMentionLabelFor();
  // A message that links a task with `+` (or by its address) is on that
  // task's mentions list: read again once it has gone out, as web's
  // composer does after a send, an edit, a forward and a schedule (#7062).
  const refreshTaskMentions = useRefreshTaskMentionsAfterSend([webAppOrigin()]);
  const [edit, setEdit] = useState<{
    of: string;
    opened: string;
    text: string;
    links: readonly RecordMentionPick[];
    people: readonly MentionPick[];
    roles: readonly MentionRolePick[];
    /** Whether its picks were read with the chapter's names in. */
    rostered: boolean;
  } | null>(null);
  const editingId = editing?.messageId ?? null;
  // The chapter's names, once they are in: an edit opened before them reads
  // its picks again when they come (#8371).
  const roster = {
    members: mentions?.members ?? [],
    roles: mentions?.roles ?? [],
  };
  const rostered = roster.members.length > 0 || roster.roles.length > 0;
  if (editing && edit?.of === editingId && rostered && !edit.rostered) {
    setEdit({
      ...edit,
      ...editMentionPicks(
        edit.opened,
        { mentioned: editing.mentioned, rolePicks: editing.rolePicks },
        roster,
      ),
      rostered: true,
    });
  } else if (editing && edit?.of !== editingId) {
    const shown = recordTokensAsLabels(editing.text, linkLabelFor, undefined, [
      webAppOrigin(),
    ]);
    setEdit({
      of: editing.messageId,
      opened: shown.text,
      text: shown.text,
      links: shown.picks,
      // The people and roles it already reached stay picks (#8371).
      ...editMentionPicks(
        shown.text,
        { mentioned: editing.mentioned, rolePicks: editing.rolePicks },
        roster,
      ),
      rostered,
    });
  } else if (!editing && edit) {
    setEdit(null);
  }
  const editNow = editing && edit?.of === editingId ? edit : null;
  const text = editing ? (editNow?.text ?? "") : draft;
  // The draft as it is now, for a schedule's answer to read: the member may
  // have written again while it was out.
  const draftNow = useRef(draft);
  useEffect(() => {
    draftNow.current = draft;
  }, [draft]);
  const write = (body: string) => {
    setHeld(null);
    setSaid(null);
    if (editing) {
      setEdit((was) => (was ? { ...was, text: body } : was));
    } else {
      onDraft(body);
    }
  };
  const list = useMentionList({
    field,
    text,
    write,
    mentions,
    draftPicks,
    onDraftPicksChange,
    edit: editNow
      ? {
          // Read again once the names are in, so its picks start again.
          key: editNow.rostered ? `${editNow.of}:names` : editNow.of,
          links: editNow.links,
          people: editNow.people,
          roles: editNow.roles,
        }
      : null,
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
  const dictationTarget = `${dictation?.key ?? ""}|${targetKey ?? ""}`;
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
  // Whether the field has focus, and whether its words run past one line:
  // the box's shape follows them (#7627).
  const [focused, setFocused] = useState(false);
  const fieldPad = useEntryPad(anatomy.field, anatomy.fieldPad);
  const oneLine = Math.max(
    anatomy.control,
    useOneEntryLine(anatomy.field, anatomy.fieldPad),
  );
  // The field's words wrapped, and how long they were when they did. The
  // field is wider in two rows than in one, so a line that wraps in one row
  // fits in two: the box stays two rows until the words get shorter than
  // when they wrapped, or it would flip between the two for ever.
  const [wrappedAt, setWrappedAt] = useState<number | null>(null);
  if (wrappedAt !== null && text.length < wrappedAt && !text.includes("\n")) {
    // Shorter now: measured again as it draws (`onContentSizeChange`).
    setWrappedAt(null);
  }
  const tall = wrappedAt !== null;
  // The field goes while dictation listens or tidies, and an unmounted
  // field says no blur: it comes back let go.
  if (dictating && focused) setFocused(false);
  // The list floats over the messages (`useFootFloat`).
  const listOpen = list.open && !dictating;
  const floatOver = useFootFloat();
  useEffect(() => () => floatOver(0), [floatOver]);
  // Said over the box once Send was pressed without it, until it is met.
  const [needsSaid, setNeedsSaid] = useState(false);
  if (!needs && needsSaid) setNeedsSaid(false);
  const plusMenu = useMenuOverKeyboard();
  const plusAt = plusMenu.at;
  const [pickingGif, setPickingGif] = useState(false);
  // Photos wait in the box, kept while editing or forwarding and drawn
  // again after; the model leaves them out of an edit or a forward.
  const staged = attach?.photos ?? [];
  // Photos that didn't upload are said once, in an error toast (#8544). One
  // that can be tried again keeps its retry mark in the box; one that was
  // refused leaves it, with why, since it would be refused the same way.
  const failedPhotos = staged.filter((photo) => photo.status === "failed");
  const photosNow = useRef(attach);
  useEffect(() => {
    photosNow.current = attach;
  });
  const failedNotice = useRef<FailedUploadsNotice | null>(null);
  useEffect(() => {
    const notice = failedUploadsNotice(
      {
        show: (line, retryAll) =>
          errorToast({
            line,
            track: "composer: photos failed",
            retry: retryAll,
          }),
        dismiss: dismissToast,
      },
      (key) => photosNow.current?.retryPhoto(key),
    );
    failedNotice.current = notice;
    return () => {
      notice.close();
      failedNotice.current = null;
    };
  }, []);
  const failedSignature = JSON.stringify(
    failedPhotos.map(({ key, retryable, reason }) => ({
      key,
      why: retryable ? null : (reason ?? ""),
    })),
  );
  useEffect(() => {
    const failed = JSON.parse(failedSignature) as {
      key: string;
      why: string | null;
    }[];
    failedNotice.current?.update(
      failed
        .filter(({ why }) => why === null)
        .map(({ key }) => ({ key, photo: true })),
    );
    for (const { key, why } of failed) {
      if (why === null) continue;
      failedNotice.current?.refused({ photo: true, why });
      photosNow.current?.removePhoto(key);
    }
  }, [failedSignature]);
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
  const gif = attach?.gif ?? null;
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
    needsSaid,
    canSend: canSend && !scheduleOut,
    busy,
    sending: answer && askPost?.posting ? "post" : sending,
    asking:
      Boolean(ask?.send) &&
      ask?.access === "yes" &&
      !answer &&
      askMentionQuestion(text, askNames) !== null,
    warned: Boolean(answer && askPost?.warned),
    held: heldLine,
    said,
    dragging: false,
    adds: {
      photos: Boolean(attach?.pickPhotos),
      gif: gif !== null && gif.off === null,
      forms: formRows.length,
    },
    focused: focused && !dictating,
    multiline: text.includes("\n") || tall,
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
  const createRows = model.adds ? formRows : [];
  const gifAdds =
    model.addsCards || (model.adds && cardWaiting?.kind === "gif");
  // A picker that closed because GIFs went away doesn't come back on its
  // own when they return.
  if ((!model.adds || !gif) && pickingGif) setPickingGif(false);
  // Nor does a menu whose plus went away (the send became held).
  if (model.plus !== "menu" && plusAt) plusMenu.close();

  // Send while dictation listens or tidies stops it and sends the words once
  // they land, for what the words were for (the channel and the reply or
  // edit): dictation dropped by a change of either sends nothing.
  const heardSend = useSendWhenHeard({
    voice,
    target: dictationTarget,
    send: () => send(),
  });
  const send = () => {
    if (dictating) {
      if (model.send.press !== "send") return;
      heardSend.hold();
      return;
    }
    switch (model.send.press) {
      case "wait":
        return;
      case "needs":
        setNeedsSaid(true);
        return;
      case "say":
        setSaid(model.send.why);
        return;
      case "send":
        break;
    }
    failedSend.current?.clear();
    voice.sent();
    // As web's: the words trimmed, then each `+` label as its token.
    const shown = text.trim();
    if (editing) {
      if (!onSaveEdit || !editNow) return;
      const id = editing.messageId;
      const of = `edit:${id}`;
      // Nothing changed: it closes without a request.
      if (editUnchanged(editNow.opened, shown)) {
        list.clearPicks();
        onCancelTarget?.();
        return;
      }
      const body = list.bodyFor(shown);
      // Said here, in the API's own words, as a forward's note is.
      if (apiTextLength(body) > CHAT_MESSAGE_CONTENT_MAX_LENGTH) {
        setHeld({
          of,
          line: tooLongRefusal("your message", CHAT_MESSAGE_CONTENT_MAX_LENGTH),
        });
        return;
      }
      setHeld(null);
      setSending("edit");
      void onSaveEdit(id, body, list.picksFor(shown), list.rolePicksFor(shown))
        .then(() => {
          refreshTaskMentions(body);
          list.clearPicks();
          if (waitingId.current === of) onCancelTarget?.();
        })
        // Still open, with why it didn't save.
        .catch((error: unknown) =>
          failedSend.current?.fail({
            of,
            ...composerSendFailure(COMPOSER_WORDS.editFailed, error),
            track: "composer: edit failed",
          }),
        )
        .finally(() => setSending(null));
      return;
    }
    if (answer) {
      // An answer posted for everyone here, with what is written going as
      // a message after it; the field keeps the words until it has posted.
      if (!askPost) return;
      const of = composerTargetKey(answer);
      // Words posted with it are for everyone: never a question for Frapp.
      const refusal = askElsewhereRefusal(
        text,
        askNames,
        ask?.access ?? "no",
        "note",
      );
      if (refusal) {
        setHeld({ of, line: refusal });
        return;
      }
      const note = list.bodyFor(shown);
      if (apiTextLength(note) > CHAT_MESSAGE_CONTENT_MAX_LENGTH) {
        setHeld({
          of,
          line: tooLongRefusal("your message", CHAT_MESSAGE_CONTENT_MAX_LENGTH),
        });
        return;
      }
      setHeld(null);
      askPost.post(note, list.picksFor(shown));
      return;
    }
    if (ask && ask.access !== "no") {
      // A question for Frapp is never posted (#4713): asked from a channel,
      // held with where to ask from a thread's reply. Each refusal keeps the
      // words and says what to change.
      const of = targetKey ?? "";
      if (ask.send && !noting) {
        const reading = readChannelAsk({
          text,
          names: askNames,
          access: ask.access,
          attachments: staged.length,
          busy: ask.busy,
        });
        if (reading.kind === "refused") {
          setHeld({ of, line: reading.reason });
          return;
        }
        if (reading.kind === "ask") {
          setHeld(null);
          setSaid(null);
          // A reply staged was context for a message that isn't being sent.
          if (target?.kind === "reply") onCancelTarget?.();
          ask.send(reading.question);
          onDraft("");
          list.clearPicks();
          return;
        }
      } else {
        // Nowhere to draw an answer: a thread's reply, New message, or the
        // note carried with a forward or a card, which everyone sees.
        const refusal = askElsewhereRefusal(
          text,
          askNames,
          ask.access,
          noting ? "note" : (ask.where ?? "reply"),
        );
        if (refusal) {
          setHeld({ of, line: refusal });
          return;
        }
      }
    }
    if (cardWaiting) {
      if (!card) return;
      const of = composerTargetKey({ kind: "card", card: cardWaiting });
      const note = list.bodyFor(shown);
      if (apiTextLength(note) > CHAT_MESSAGE_CONTENT_MAX_LENGTH) {
        setHeld({
          of,
          line: tooLongRefusal("your message", CHAT_MESSAGE_CONTENT_MAX_LENGTH),
        });
        return;
      }
      setHeld(null);
      setSaid(null);
      setSending("forward");
      void card
        .onSend(note, list.picksFor(shown))
        .then(() => {
          // The card and its note went together; the host lets the card go.
          refreshTaskMentions(note);
          onDraft("");
          list.clearPicks();
        })
        // Both stay, with why, and nothing was made (#8187).
        .catch((error: unknown) => {
          failedSend.current?.fail({
            of,
            ...composerCardFailure(error),
            track: "composer: card failed",
          });
        })
        .finally(() => setSending(null));
      return;
    }
    if (passing) {
      if (!onForward) return;
      const id = passing.messageId;
      const of = `${passing.kind}:${id}`;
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
      setSending("forward");
      void onForward(id, note, list.picksFor(shown))
        .then(() => {
          refreshTaskMentions(note);
          // The note went with it. The strip goes only if it still holds
          // the message sent, never one picked while this was on its way.
          onDraft("");
          list.clearPicks();
          if (waitingId.current === of) onCancelTarget?.();
        })
        // Still waiting, with why it didn't go, in the picker's own words.
        .catch((error: unknown) =>
          failedSend.current?.fail({
            of,
            ...forwardFailure(error),
            track: "composer: forward failed",
          }),
        )
        .finally(() => setSending(null));
      return;
    }
    setSaid(null);
    const sent = list.bodyFor(shown);
    onSend({
      body: sent,
      mentionPicks: list.picksFor(shown),
      rolePicks: list.rolePicksFor(shown),
      restoreText: shown,
    });
    refreshTaskMentions(sent);
    list.clearPicks();
  };
  useEffect(() => {
    sendNow.current = send;
  });

  // Send later, for a new message or a reply once there is something to
  // send: never an edit, a forward, a card or an answer to post.
  const laterShown =
    sendLater !== null &&
    !dictating &&
    model.send.state === "ready" &&
    (target === null || target.kind === "reply");
  const [later, setLater] = useState<WhenStep>(null);
  // Where Send stood as it was held: the times open beside it.
  const sendBox = useRef<View>(null);
  const [laterAt, setLaterAt] = useState<Box | null>(null);
  // Its times go with it (the box was sent or emptied meanwhile), except
  // the day and time while a schedule from it is out.
  const scheduling = useRef(false);
  if (!laterShown && later === "times") setLater(null);
  const scheduleAt = (at: Date): Promise<void> => {
    if (!sendLater) return Promise.resolve();
    const of = targetKey ?? "";
    const shown = text.trim();
    const photosSent = staged;
    const replyToId = target?.kind === "reply" ? target.messageId : null;
    // The picks in the words, put back with them if it fails (#6844).
    const picks = list.heldPicks();
    const sentText = list.bodyFor(shown);
    return scheduleFromComposer({
      sendLater,
      inFlight: scheduling,
      hold: setScheduleOut,
      refusal: sendLaterRefusal({
        text: shown,
        files: staged.length,
        uploading: staged.some(
          (photo) => photo.status === "uploading" || !photo.attachment,
        ),
        failedUpload: staged.some((photo) => photo.status === "failed"),
        // The phone's box runs no commands.
        command: false,
        // A question for Frapp is never posted (#4713); while it isn't
        // known whether this member has Ask, it is held the same way.
        asksFrapp:
          ask !== null &&
          ask.access !== "no" &&
          askMentionQuestion(shown, askNames) !== null,
        offline: sendLater.offline,
      }),
      send: {
        text: sentText,
        attachments: photosSent.flatMap((photo) =>
          photo.attachment ? [photo.attachment] : [],
        ),
        mentionPicks: list.picksFor(shown),
        rolePicks: list.rolePicksFor(shown),
        replyToId,
      },
      at,
      words: shown,
      // The words and their picks clear on the press; the photos leave the
      // box only once it is scheduled, as today's phone does, and Send
      // waits meanwhile so they can't go twice.
      clear: () => {
        setHeld(null);
        setSaid(null);
        voice.sent();
        onDraft("");
        list.clearPicks();
        // Read as empty at once: an answer may come before the box draws.
        draftNow.current = "";
      },
      untouched: () => draftNow.current === "",
      restore: () => {
        onDraft(text);
        list.restorePicks(picks);
      },
      shown: () => mounted.current,
      report: (line, { lasting }) =>
        errorToast({ line, track: "composer: schedule failed", lasting }),
      scheduled: () => {
        for (const photo of photosSent) attach?.removePhoto(photo.key);
        refreshTaskMentions(sentText);
      },
      replyStaged: () => waitingId.current === of,
      cancelReply: () => onCancelTarget?.(),
    });
  };
  const pickPhotos = model.adds ? (attach?.pickPhotos ?? null) : null;
  const entries: MenuEntry[] =
    model.plus === "menu" && attach
      ? [
          ...(pickPhotos
            ? [
                {
                  label: COMPOSER_WORDS.photo,
                  icon: "photo" as const,
                  // One card per message, never with photos (#8187).
                  detail:
                    attach.photoOff ??
                    (cardWaiting
                      ? COMPOSER_CARD_WORDS.sendFirst(
                          composerCardThing(cardWaiting),
                        )
                      : undefined),
                  disabled: attach.photoOff !== null || !model.addsPhotos,
                  onSelect: pickPhotos,
                },
              ]
            : []),
          ...(gif
            ? [
                {
                  label: COMPOSER_WORDS.gif,
                  icon: "gif" as const,
                  detail:
                    gif.off ??
                    (cardWaiting && !gifAdds
                      ? COMPOSER_CARD_WORDS.sendFirst(
                          composerCardThing(cardWaiting),
                        )
                      : undefined),
                  // Another GIF replaces a waiting GIF; any other card
                  // holds it.
                  disabled: gif.off !== null || !gifAdds,
                  onSelect: () => setPickingGif(true),
                },
              ]
            : []),
          ...createRows.map(({ kind, label, why }): MenuEntry => ({
            label,
            track: "composer: label",
            icon: CREATE_SYMBOLS[kind],
            detail:
              why ??
              (create?.drafts.has(kind) ? CREATE_CARD_WORDS.draft : undefined),
            disabled: why !== null,
            onSelect: () => create?.onOpen(kind),
          })),
        ]
      : [];
  // A GIF is all this plus holds (a thread's reply): it opens the picker
  // itself, and is named for it. With no GIF it could open (offline, none
  // set up), no plus. The model decides which.
  const gifOnly = model.plus === "gif";
  const hasPlus = model.plus !== null;
  const openPlus = (event: GestureResponderEvent) => {
    if (gifOnly) {
      setPickingGif(true);
      return;
    }
    // Upward from the plus, once the keyboard is down (`useMenuOverKeyboard`).
    plusMenu.open(event);
  };
  const takePhoto = attach?.takePhoto ?? null;
  const cameraOff = attach?.cameraOff ?? null;
  const boxParts = {
    plus: hasPlus ? (
      <FieldPlus
        key="plus"
        button={plusMenu.button}
        testID="composer-plus"
        label={gifOnly ? COMPOSER_WORDS.sendGif : COMPOSER_WORDS.add}
        open={gifOnly ? pickingGif : plusAt !== null}
        onPress={openPlus}
      />
    ) : null,
    // The field and its placeholder, drawn by us on one line that fades
    // out at its end: the system's wraps a long channel's name to two
    // lines in a one-row box, and the phone measured it as words (Paul,
    // 2026-12-14). The wrapper keeps its key in both shapes, so the field
    // is never remounted and keeps its focus.
    field: (
      <View key="field" style={styles.fieldWrap}>
        {text.length === 0 && !model.fieldLocked ? (
          <Text
            testID="composer-placeholder"
            numberOfLines={1}
            ellipsizeMode="tail"
            pointerEvents="none"
            importantForAccessibility="no"
            accessibilityElementsHidden
            style={[
              styles.placeholder,
              model.shape === "stacked" && styles.fieldStacked,
            ]}
          >
            {cardWaiting ? COMPOSER_CARD_WORDS.placeholder : placeholder}
          </Text>
        ) : null}
        <TextInput
          ref={field}
          testID="composer-field"
          {...fieldWords}
          {...list.fieldProps}
          onChangeText={(body) => {
            list.fieldProps.onChangeText(body);
            if (body && !editing) onTyping?.();
          }}
          onSelectionChange={(event) => {
            list.fieldProps.onSelectionChange(event);
            voice.noteSelection(event.nativeEvent.selection);
          }}
          onFocus={() => {
            list.fieldProps.onFocus();
            setFocused(true);
          }}
          onBlur={() => {
            list.fieldProps.onBlur();
            setFocused(false);
          }}
          onContentSizeChange={(event) => {
            // Only words count: an empty field is one line. A second line
            // adds a whole line's height, so more than the pad is a wrap.
            if (
              wrappedAt === null &&
              text.length > 0 &&
              event.nativeEvent.contentSize.height > oneLine + anatomy.fieldPad
            ) {
              setWrappedAt(text.length);
            }
          }}
          accessibilityLabel={placeholder}
          multiline
          editable={!model.fieldLocked}
          accessibilityState={{ busy: model.fieldLocked }}
          style={[
            styles.field,
            // Typed words level with the placeholder's, which is a `Text`.
            fieldPad,
            model.shape === "stacked" && styles.fieldStacked,
            // Emptied by a send, an iPhone's field can keep the height its
            // words had, with the cursor a line over the placeholder (Paul,
            // 2026-12-21, #8533): with no words it is told its height.
            Platform.OS === "ios" && text.length === 0 && { height: oneLine },
            busy && styles.fieldBusy,
          ]}
        />
      </View>
    ),
    camera: takePhoto ? (
      <DictationControl
        key="camera"
        testID="composer-camera"
        label={COMPOSER_WORDS.takePhoto}
        glyph={anatomy.glyph.camera}
        off={cameraOff}
        onPress={() => {
          if (cameraOff !== null) {
            toast({ line: cameraOff, track: "composer: camera off" });
            return;
          }
          takePhoto();
        }}
      />
    ) : null,
    mic: (
      <DictationControl
        key="mic"
        testID="composer-mic"
        label={DICTATION_COPY.dictate}
        glyph={anatomy.glyph.mic}
        onPress={() => {
          // The field lets go first, so its blur reaches everything that
          // follows its focus (the box's shape, the `@` list), whether or
          // not dictation then starts (a refused microphone doesn't).
          field.current?.blur();
          voice.start();
        }}
      />
    ),
    cancel: (
      <DictationControl
        key="cancel"
        testID="composer-cancel"
        label={DICTATION_COPY.cancel}
        glyph={anatomy.glyph.stop}
        onPress={heardSend.cancel}
      />
    ),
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
      <View key="send" ref={sendBox} collapsable={false} testID="composer-send">
        <SendButton
          track="composer: send label"
          label={model.send.label}
          ready={model.send.state === "ready"}
          why={model.send.why}
          glyph={model.send.glyph}
          inert={model.send.press === "wait"}
          onPress={send}
          onLongPress={
            laterShown
              ? () =>
                  openBeside(sendBox.current, (box) => {
                    setLaterAt(box);
                    setLater("times");
                  })
              : undefined
          }
          longPressLabel={laterShown ? SCHEDULE_COPY.sendLater : undefined}
        />
      </View>
    ),
  };
  // The box (#7627): what comes before the field, the field, then the
  // tools in one row of their own. Stacked, the plus joins the tools at
  // their start and the rest sit at their end; the field is never moved or
  // remounted as the shape changes, so it keeps its focus (a focused field
  // taken out of its parent loses it on iOS).
  // The box is one row, or two real rows (Paul, 2026-12-14): the words on
  // top and the tools under them, never one row left to wrap, which on the
  // phone squeezed into a line and pushed Send off the edge. The field
  // stays first in the top row in both shapes, so it is never remounted.
  // Under the words: the plus (or dictation's cancel) at the start, the
  // rest at the end, as Claude's app draws it.
  // The photos waiting sit at the top of the box, over the words (#8179),
  // in their own keyed row, so the words row never remounts as they come
  // and go.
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
          onChange={
            gifAdds && gif?.off === null ? () => setPickingGif(true) : null
          }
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
  const uploads =
    model.uploads && attach ? (
      <ComposerUploads
        key="uploads"
        photos={photos}
        pending={picking && !model.wordsOnly}
        edge={waitingCard ? "box" : "box-top"}
        onRemove={attach.removePhoto}
        onRetry={attach.retryPhoto}
      />
    ) : null;
  const drawBox = () => {
    // Always a list, so the top row is the same element in both shapes.
    if (model.rows === null) {
      return [
        waitingCard,
        uploads,
        <View key="top" style={styles.row} testID="composer-row">
          {model.box.map((part) => boxParts[part])}
        </View>,
      ];
    }
    const tools = model.rows.tools;
    const lead = tools[0] === "plus" || tools[0] === "cancel" ? 1 : 0;
    const level = tools.includes("level");
    return [
      waitingCard,
      uploads,
      <View key="top" style={styles.row} testID="composer-row">
        {model.rows.words.map((part) => boxParts[part])}
      </View>,
      <View key="tools" style={styles.row} testID="composer-tools">
        {tools.slice(0, lead).map((part) => boxParts[part])}
        {level ? null : <View key="spacer" style={styles.spacer} />}
        {tools.slice(lead).map((part) => boxParts[part])}
      </View>,
    ];
  };
  // The strip's remove waits while its own forward is out.
  const stripWaits = forwardOut && (passing !== null || answer !== null);
  const over = model.parts.filter((part) => part !== "box");
  const parts = {
    drop: null,
    target:
      target && target.kind !== "card" ? (
        <View key="target" style={styles.target} testID="composer-target">
          <View style={styles.targetWords}>
            {/* A reply's author as its quote will draw them (#8205): their
              small face, and their name in their role's colour. */}
            {target.kind === "reply" && target.author ? (
              <View style={styles.targetAuthor}>
                <Text style={styles.targetTitle}>
                  {COMPOSER_WORDS.replyingTo}
                </Text>
                <Face
                  size="tiny"
                  name={target.name}
                  src={target.author.src}
                  tint={target.author.tint}
                />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.targetName,
                    styles.targetAuthorName,
                    target.author.roleColor
                      ? { color: target.author.roleColor }
                      : null,
                  ]}
                >
                  {emojiText(target.name, "meta")}
                </Text>
              </View>
            ) : (
              <Text numberOfLines={1} style={styles.targetTitle}>
                {target.kind === "edit" ? (
                  COMPOSER_WORDS.editing
                ) : target.kind === "ask" ? (
                  <>
                    {`${ASK_MENTION_NAME} · `}
                    <Text style={styles.targetName}>{target.question}</Text>
                  </>
                ) : target.name === null ? (
                  COMPOSER_WORDS.forwarding
                ) : (
                  <>
                    {target.kind === "reply"
                      ? COMPOSER_WORDS.replyingTo
                      : COMPOSER_WORDS.forwardingFrom}{" "}
                    <Text style={styles.targetName}>
                      {emojiText(target.name, "meta")}
                    </Text>
                  </>
                )}
              </Text>
            )}
            {target.kind !== "edit" ? (
              <Text numberOfLines={1} style={styles.targetLine}>
                {emojiText(target.text, "meta")}
              </Text>
            ) : null}
            {target.kind === "ask"
              ? askPost?.lines.map((line) => (
                  <Text key={line} style={styles.targetAskLine}>
                    {line}
                  </Text>
                ))
              : null}
          </View>
          {/* While a forward is on its way its remove waits: dimmed, out of
              a touch's and a screen reader's reach, and deaf to a press
              that gets through anyway. */}
          <View
            style={stripWaits && styles.waiting}
            pointerEvents={stripWaits ? "none" : "auto"}
            accessibilityElementsHidden={stripWaits}
            importantForAccessibility={
              stripWaits ? "no-hide-descendants" : "auto"
            }
          >
            <IconButton
              symbol={anatomy.glyph.remove}
              size="base"
              label={
                target.kind === "reply"
                  ? COMPOSER_WORDS.stopReplying
                  : target.kind === "edit"
                    ? COMPOSER_WORDS.stopEditing
                    : target.kind === "ask"
                      ? ASK_POST_COPY.cancel
                      : COMPOSER_WORDS.stopForwarding
              }
              onPress={() => {
                if (stripWaits) return;
                setHeld(null);
                onCancelTarget?.();
              }}
            />
          </View>
        </View>
      ) : null,
    dictated: (
      <DictationOver
        key="dictated"
        notice={dictating ? null : voice.dictation.notice}
        fullText={
          voice.fullBy === "cap"
            ? DICTATION_COPY.notice.fullDictation
            : DICTATION_COPY.notice.fullMessage
        }
        onDismiss={voice.dictation.dismiss}
      />
    ),
    status: (
      <Text
        key="status"
        testID="composer-status"
        accessibilityRole="alert"
        style={styles.hold}
      >
        {model.status.join("\n")}
      </Text>
    ),
    box: (
      <View key="box" testID="composer-box">
        {/* A plain view: an animated frame would grow from its top while
            the box stands on its foot, lifting the box off the keyboard, or
            sinking it under, until the animation caught up (Paul,
            2026-12-19). */}
        <View
          style={[
            styles.bar,
            (hasPlus || model.shape === "stacked" || dictating) &&
              styles.barWithPlus,
          ]}
          testID="composer-bar"
        >
          {/* The box is glass, as the tab bar is (R6Phones' `.bar`, #7834):
              the messages pass under it. Behind everything in it, and the
              shape's corner clips its blur. */}
          <Glass style={styles.glass} />
          {drawBox()}
        </View>
      </View>
    ),
  };
  return (
    // Its margins pass touches through to the messages under them (#7834).
    // It owns its bottom edge: a gap over the keyboard, following it frame
    // by frame, a drag included, or clear of the home bar (#7626, #8028).
    // The screens it sits in add nothing under it.
    <ScreenBottomEdge
      gap={anatomy.edge}
      pointerEvents="box-none"
      style={styles.wrap}
      testID="composer"
    >
      <View pointerEvents="box-none" style={styles.stack}>
        {over.length > 0 ? (
          // What is read over the box sits on a solid card, since the
          // messages pass under the composer (the glass rule, #6445).
          <View style={[menuParts.surface, styles.over]} testID="composer-over">
            {over.map((part) => parts[part])}
          </View>
        ) : null}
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
        {parts.box}
      </View>
      <Menu
        at={plusAt}
        entries={entries}
        onClose={plusMenu.close}
        side="above"
        label={COMPOSER_WORDS.add}
      />
      {sendLater ? (
        <WhenMenu
          step={later}
          onStep={setLater}
          beside={laterAt}
          times={SEND_LATER_TIMES}
          onPick={scheduleAt}
        />
      ) : null}
      {gif ? (
        <GifPicker
          open={pickingGif}
          onClose={() => setPickingGif(false)}
          provider={gif.provider}
          onPick={(picked) => {
            setSaid(null);
            gif.send(picked);
          }}
        />
      ) : null}
    </ScreenBottomEdge>
  );
}

/**
 * The line in the composer's place where the member can't post (a read-only
 * channel, the audit log, a thread they can't reply in): the composer's
 * glass box with the reason in it, floating where the composer would, and
 * clear of the home bar as the composer is (#7626, #7834).
 */
export function ComposerRefusal({ line }: { line: string }) {
  return (
    <ScreenBottomEdge
      gap={anatomy.edge}
      pointerEvents="box-none"
      style={styles.wrap}
    >
      <Glass style={styles.refusal}>
        <Text style={styles.refusalWords}>{line}</Text>
      </Glass>
    </ScreenBottomEdge>
  );
}

/**
 * The box in the composer's place while the member is timed out or muted
 * where they are (#8299, `composerHold`): the composer's glass box, with
 * what holds it and how long is left, and no plus or Send. The draft stays
 * with the screen, so it is back in the box when this goes. Web's is
 * `ComposerHeld` in its composer.
 */
export function ComposerHeld({ hold }: { hold: ComposerHold }) {
  return (
    <ScreenBottomEdge
      gap={anatomy.edge}
      pointerEvents="box-none"
      style={styles.wrap}
    >
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={hold.label}
        testID="composer-held"
      >
        <Glass style={styles.held}>
          <Symbol
            name={hold.kind === "timeout" ? "time" : "mute"}
            size="small"
            tint={color.textMuted}
          />
          <Text style={styles.heldTitle} numberOfLines={1}>
            {hold.title}
          </Text>
          {hold.detail ? (
            <Text style={styles.heldLeft}>{hold.detail}</Text>
          ) : null}
        </Glass>
      </View>
    </ScreenBottomEdge>
  );
}

// Every size, gap and colour here is the composer's anatomy
// (`composerAnatomy`), the same values web's stylesheet is written from.
const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: size.screenInset,
    paddingTop: anatomy.above,
  },
  stack: { gap: anatomy.lines },
  // The closed list takes no room: it gives back the gap above the box.
  listShut: { marginBottom: -anatomy.lines },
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
  targetAuthor: {
    flexDirection: "row",
    alignItems: "center",
    gap: replyAnatomy.gap,
  },
  targetAuthorName: { flexShrink: 1 },
  targetLine: { ...text("meta"), color: COMPOSER_QUIET_INK },
  targetAskLine: { ...text("meta"), color: color.text, marginTop: space[1] },
  waiting: { opacity: opacity.disabled },
  // One line of words fills the box exactly: the field is a control tall,
  // its line centred by `fieldPad`, so the words sit level with the plus and
  // Send. As it grows they stay at its foot, as web's do.
  bar: {
    gap: anatomy.rowGap,
    minHeight: anatomy.height,
    paddingLeft: anatomy.fieldStart,
    paddingRight: anatomy.inset,
    paddingVertical: anatomy.inset,
    borderRadius: radius[anatomy.corner],
    // A field's edge, over the glass: an input's edge holds 3:1 (#6684).
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.fieldEdge,
  },
  // The box's glass, under its parts, in the box's own corner; the box draws
  // the edge, so the glass draws none of its own.
  glass: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius[anatomy.corner],
    borderWidth: 0,
  },
  over: { gap: anatomy.lines, paddingHorizontal: space[2.5] },
  // The plus sits at the field's start, so the bar's inset is the send's.
  barWithPlus: { paddingLeft: anatomy.inset },
  // A row of the box: the one row at rest, or the words and the tools
  // under them while writing (#7627).
  row: { flexDirection: "row", alignItems: "flex-end", gap: anatomy.gap },
  spacer: { flex: 1 },
  fieldWrap: { flex: 1, justifyContent: "flex-end" },
  // The placeholder sits where the field's first line does.
  placeholder: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    ...text(anatomy.field),
    // Muted, not faint: it sits on the box's glass (#8087).
    color: COMPOSER_QUIET_INK,
    paddingTop: anatomy.fieldPad,
    paddingBottom: anatomy.fieldPad,
  },
  field: {
    ...text(anatomy.field),
    // Android's field pads its sides by default; the placeholder doesn't.
    paddingHorizontal: 0,
    color: color.text,
    minHeight: anatomy.control,
    maxHeight: anatomy.fieldMax,
    paddingTop: anatomy.fieldPad,
    paddingBottom: anatomy.fieldPad,
    // Android's multiline field otherwise sets its words at the top.
    ...(Platform.OS === "android"
      ? { textAlignVertical: "center" as const }
      : {}),
  },
  // The words row: its words at the box's own start.
  fieldStacked: {
    paddingHorizontal: anatomy.fieldStart - anatomy.inset,
  },
  fieldBusy: { opacity: opacity.disabled },
  refusal: {
    minHeight: anatomy.height,
    justifyContent: "center",
    paddingHorizontal: anatomy.fieldStart,
    paddingVertical: anatomy.inset,
    borderRadius: radius[anatomy.corner],
  },
  refusalWords: {
    ...text("meta"),
    color: color.textMuted,
    textAlign: "center",
  },
  held: {
    minHeight: anatomy.height,
    flexDirection: "row",
    alignItems: "center",
    gap: anatomy.gap,
    paddingHorizontal: anatomy.fieldStart,
    paddingVertical: anatomy.inset,
    borderRadius: radius[anatomy.corner],
  },
  heldTitle: { ...text("body", "semibold"), color: color.text, flex: 1 },
  heldLeft: {
    ...text("body"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
});
