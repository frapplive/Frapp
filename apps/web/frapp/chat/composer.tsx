"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import type { OutboxAttachment } from "@repo/chat-core/adapters";
import {
  titleCommandText,
  type SlashCommand,
} from "@repo/chat-core/integrations";
import {
  slashBareStep,
  slashCommandOf,
  slashElsewhereLine,
  slashListQuery,
  slashListRows,
  slashRefusal,
  slashStep,
  type SlashGate,
  type SlashRunFailure,
  type SlashSeed,
} from "@repo/chat-core/slash-step";
import type {
  DispatchChoice,
  DispatchChoices,
  ResolveMember,
} from "@repo/chat-core/dispatch";
import {
  composerModel,
  type ComposerPart,
} from "@repo/chat-core/composer-model";
import {
  composerTargetKey,
  editUnchanged,
  type ComposerTarget,
} from "@repo/chat-core/composer-target";
import {
  plusCreateRows,
  type PlusCreateContext,
} from "@repo/chat-core/plus-menu";
import {
  gifToSend,
  scheduleFromComposer,
  sendLaterRefusal,
  useGifAvailability,
  useRefreshTaskMentionsAfterSend,
  useRecordMentionLabelFor,
  type AskPostInComposer,
  type ComposerSendLater,
  type GifToSend,
} from "@repo/hooks";
import { forwardFailure } from "@repo/hooks/forward-destinations";
import {
  acceptAttribute,
  apiTextLength,
  ASK_MENTION_NAME,
  askMentionQuestion,
  askElsewhereRefusal,
  readChannelAsk,
  CHAT_MESSAGE_CONTENT_MAX_LENGTH,
  COMPOSER_WORDS,
  ASK_POST_COPY,
  CREATE_CARD_WORDS,
  editMentionPicks,
  recordTokensAsLabels,
  tooLongRefusal,
  SLASH_WORDS,
  type AskAccess,
  type DraftPicks,
  type MentionPick,
  type MentionRolePick,
  type PickedMentionSpan,
  type RecordMentionPick,
  COMPOSER_CARD_WORDS,
} from "@repo/validation";
import { composerAnatomy } from "@repo/theme/tokens";
import { COMPOSER_SURFACES } from "@repo/chat-core/composer-states";
import { filesFromClipboard } from "@/lib/chat/clipboard-files";
import { cn } from "../ui/cn";
import { COMPOSER_BOX_CLASS, COMPOSER_PLACE_CLASS } from "./composer-look";
import { EmojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { useElementWidth } from "../ui/element-width";
import { growField } from "../ui/grow-field";
import { dismissToast, errorToast } from "../ui/toast";
import {
  composerSendFailure,
  failedSendNotice,
  type FailedSendNotice,
} from "@repo/chat-core/failed-send-notice";
import { IconButton } from "../ui/icon-button";
import { COMPOSER_GLYPH } from "../ui/composer-glyphs";
import { SendButton } from "../ui/send-button";
import { Menu, type MenuEntry } from "../ui/menu";
import type { CreateKind } from "@repo/hooks/create-drafts";
import { EmojiPicker } from "./emoji-picker";
import { GifPicker, GifSymbol } from "./gif-picker";
import {
  DRAFT_SCOPE,
  MentionList,
  mentionOptionId,
  useMentionList,
  type ComposerMentions,
  type MentionRoleRow,
} from "./mention-list";
import { FieldChips, fieldChipsStyle } from "./field-chips";
import { S } from "../ui/symbol";
import type { ComposerHold } from "@repo/chat-core/composer-hold";
import { ComposerUploads } from "./composer-uploads";
import { WaitingCard } from "./composer-card";
import { WaitingGif } from "./composer-gif";
import type { WaitingCardWarn } from "@repo/hooks/use-event-reach";
import {
  composerCardKey,
  composerCardFailure,
  composerCardThing,
} from "@repo/chat-core/composer-card";
import { useStagedFiles, type StagedFile } from "./staged-files";
import { ownOrigins } from "./own-link";
import { SendLater } from "./send-later";
import {
  SlashChoiceList,
  slashChoiceId,
  SlashList,
  slashOptionId,
} from "./slash-list";
import { useChannelAskAccess } from "../ask/ask-in-channel";

/**
 * The composer (R6Composer, R15Messages): one row that grows with what is
 * written, an emoji button, and a round send that stays grey, and says why,
 * while there is nothing to send. Enter sends, Shift+Enter starts a new
 * line, and Escape stops replying or editing.
 *
 * Over it, a strip says what the next send does: answer a message (its
 * sender and words), or change your own (with a check to save). Your draft
 * is kept per conversation while you edit, and comes back after.
 *
 * A message picked to forward here (#6524) waits in the same strip, with a
 * remove. What is written under it is its note, with every rule the field
 * has (`@`, `+`, emoji), and Send forwards the two together; it can go with
 * no note at all. A forward carries no photos, GIF or card, so the plus
 * steps aside while one waits. Removing it, or Escape, forwards nothing.
 *
 * The plus at the field's start (R6Composer, #6450 step 3b) adds a Photo (or
 * video) or a GIF. Photos, videos, and files pasted or dropped on the
 * conversation go up at once and wait inside the box over the words until
 * sent, each with its own remove, grey with a ring filling while still on
 * their way (`composer-uploads.tsx`, #8179); Send waits for them. A GIF goes
 * as its own message, a reply when one is staged. Where a GIF is all it can
 * add, the plus opens the GIF picker itself.
 *
 * Its Poll, Event and Task (#6450 step 3c) open their forms beside the
 * conversation (`create-pane.tsx`). What the plus offers, greys and why is
 * the shared `plusMenuModel`, with the board's rows: a role that can't make
 * one doesn't see it, and one that can't be made this second (offline, a
 * reply or photos waiting) is greyed with its reason. A form holding a kept
 * draft says Draft beside its row.
 *
 * Typing `@` (#6450 step 3d) lists people, then roles with how many each
 * reaches, over the field (`mention-list.tsx`), wherever `mentions` is
 * given: a conversation's message, a thread's reply, and an edit in either.
 * The New message pane has none yet: it has no channel to count readers in. A person picked goes with the send as a pick, so the
 * mention reaches the one picked.
 *
 * Typing `+` (#6450 step 3e) lists the tasks the member can see, wherever
 * the chapter has Tasks on, the New message pane included (`mention-list.tsx`):
 * a pick writes `+` and the title, and the send writes the task's token in
 * its place, which the message draws as a pill (`task-pill.tsx`).
 *
 * `@Frapp` in a channel's message (#4713, 3E9 #7370) asks Frapp Intelligence
 * instead of posting, for a member with Ask (`ask`): nothing is sent, and
 * the answer is drawn in the conversation for them alone. While the words
 * name `@Frapp`, a line over the box says so before it happens, and Frapp is
 * the first row of the `@` list. While it isn't known yet whether they have
 * Ask the message is held, never posted; without Ask it is ordinary words.
 * Where there is nowhere to draw an answer (a thread's reply, a new
 * message) a question is held with why.
 *
 * Typing `/` in a channel's own box (`slash`, #7873) lists its commands over
 * the field (`slash-list.tsx`); a typed one runs as today's web chat runs it,
 * or opens the plus's form filled with what was typed (`slash-step` in
 * `@repo/chat-core`). Elsewhere a command is held with why; `/title` is words
 * everywhere.
 *
 * Send later (R15Messages, #4956), where `sendLater` is given: a clock
 * beside Send once there is something to send, for a new message or a
 * reply, with three ready times and a day and time of the member's own
 * (`send-later.tsx`). What can't be scheduled is held over the box with why
 * (`sendLaterRefusal`). The box clears as the request goes, its words, picks
 * and files together, and Send waits for the answer; all of it comes back if
 * it fails while the box is still empty, and a failure after the composer
 * has gone is a toast with the words (`scheduleFromComposer`). A reply strip
 * goes once it is scheduled.
 *
 * A role picked from the `@` list is held by its saved id (#7614) and goes
 * with the send, the edit and a scheduled message as a role pick.
 *
 * An answer staged to post for everyone here (`askPost`) waits in the strip
 * like a forward, with what not everyone here can open, and Send posts it;
 * words written with it go as a message after it.
 *
 * What shows, in what order, and what Send does is the shared composer
 * model (`@repo/chat-core/composer-model`, #7626), the phone's too, and
 * every size and colour is the composer's anatomy (`composerAnatomy`): this
 * file draws them and keeps its own state. Lines about the send (a hold,
 * what it needs, why a press didn't go) sit over the box, as the phone's
 * do, where they read with the strip.
 */

/** The plus's glyph, by the composer's anatomy (#7626). */
const PlusGlyph = COMPOSER_GLYPH[composerAnatomy.glyph.plus];
/** A strip's remove, by the composer's anatomy (#7629). */
const RemoveGlyph = COMPOSER_GLYPH[composerAnatomy.glyph.remove];

/** The symbol on each of the plus's form rows (R6Composer). */
const CREATE_ICONS: Record<CreateKind, ReactNode> = {
  poll: <S.poll />,
  event: <S.calendar />,
  task: <S.done />,
};

/**
 * The plus's Poll, Event and Task: what the shared model needs beyond the
 * composer's own reply and photos, which forms hold a draft, and what
 * picking one does.
 */
export type ComposerCreate = {
  context: PlusCreateContext;
  drafts: ReadonlySet<CreateKind>;
  /** Opens a form: on its kept draft, or on `seed` from a typed command. */
  onOpen: (kind: CreateKind, seed?: SlashSeed) => void;
};

/**
 * A channel's slash commands (#7873): what gates them, who `@member` names,
 * and running one. The run answers with why it didn't go (and, when it named
 * several prospects, which to pick from), or `null` once it ran (a line that
 * stays, for a write that went with something lost, is the host's to show).
 */
export type ComposerSlash = {
  gate: SlashGate;
  resolveMember: ResolveMember;
  run: (command: SlashCommand, args: string) => Promise<SlashRunFailure | null>;
};

/** What the box needs for the card waiting in it (#8187). */
export type ComposerCardControls = {
  /** Its form is open again: Send waits for Update. */
  editing: boolean;
  /** Who here won't see it whole, and the button that fixes it (#8279). */
  warn?: WaitingCardWarn | null;
  onEdit: () => void;
  onRemove: () => void;
  /** Sends the card with the words as its note. Rejects to keep both. */
  onSend: (note: string, mentionPicks: MentionPick[]) => Promise<void>;
  /** A GIF picked from the plus waits as a card instead of sending. */
  onStageGif?: (gif: GifToSend) => void;
};

export function Composer({
  placeholder,
  draft,
  onDraftChange,
  target,
  onCancelTarget,
  onSend,
  onSaveEdit,
  onForward,
  ask = null,
  askPost = null,
  askElsewhere = "reply",
  onTyping,
  className = COMPOSER_PLACE_CLASS,
  hold = null,
  needs = null,
  takesFocus = true,
  busy = false,
  uploadTo = null,
  uploadThreadRootId = null,
  onSendGif,
  dropZone,
  create,
  mentions,
  draftPicks,
  onDraftPicksChange,
  sendLater = null,
  slash = null,
  card = null,
}: {
  placeholder: string;
  draft: string;
  onDraftChange: (text: string) => void;
  target: ComposerTarget | null;
  onCancelTarget: () => void;
  /**
   * Sends a new message, or a reply to `target`, with the photos and files
   * waiting in the box. Answering `false` says they weren't taken, and
   * the box keeps them.
   */
  onSend: (
    text: string,
    attachments: OutboxAttachment[],
    /** The people picked from the `@` list that the words still name. */
    mentionPicks: MentionPick[],
    /** The roles picked from the `@` list that the words still name. */
    rolePicks: MentionRolePick[],
  ) => void | false;
  /**
   * Saves the change to `target`'s message, with the people picked while
   * editing (the server keeps the ones it was sent with). Rejects to keep
   * editing.
   */
  onSaveEdit: (
    messageId: string,
    text: string,
    mentionPicks: MentionPick[],
    rolePicks: MentionRolePick[],
  ) => Promise<void>;
  /**
   * Forwards `target`'s message here with the note written under it, which
   * may be empty. Rejects to keep the message and the note waiting.
   */
  onForward?: (
    messageId: string,
    note: string,
    mentionPicks: MentionPick[],
  ) => Promise<void>;
  /**
   * Asking Frapp from this conversation (#7370): set where a member with
   * Ask writes in a channel, and Send asks a message naming `@Frapp`
   * instead of posting it.
   */
  ask?: { busy: boolean; send: (question: string) => void } | null;
  /**
   * The answer waiting in the strip to be posted here (`target` "ask"):
   * what posting does and what not everyone can open, and the post itself.
   * The field's words go as a message after it, once it is posted.
   */
  askPost?: AskPostInComposer | null;
  /**
   * Where this composer is when it can't ask (no `ask`): a thread's reply,
   * or New message. `@Frapp` is held with where to ask instead.
   */
  askElsewhere?: "reply" | "new";
  onTyping: () => void;
  /** Its inset: the conversation's, or a thread's narrower one (R6Thread). */
  className?: string;
  /**
   * Why nothing can be sent right now, said over the box while it lasts:
   * a thread reply offline, which has no outbox to wait in.
   */
  hold?: string | null;
  /**
   * What a send still needs that the member can give (someone to send it
   * to, in a new message). Send is grey and says it under the pointer, and
   * a press says it over the box, as it does for an empty box.
   */
  needs?: string | null;
  /**
   * Whether the box takes the cursor as it appears. Not where something
   * comes before the words: who a new message is to.
   */
  takesFocus?: boolean;
  /**
   * The send is on its way and the box waits for it, dimmed in place with
   * its words still in it: nothing can be written or sent meanwhile.
   */
  busy?: boolean;
  /**
   * The channel a photo or file goes up to: set, the plus offers Photo, and
   * a paste or drop of files adds them. Not in a new message, which has no
   * channel yet.
   */
  uploadTo?: string | null;
  /**
   * The thread root id when uploading from a thread composer: isolates staged
   * files from the parent channel and requests upload URLs with `for_thread`.
   */
  uploadThreadRootId?: string | null;
  /** Sends a picked GIF as its own message; set, the plus offers GIF. */
  onSendGif?: (gif: GifToSend) => void;
  /** Where a file can be dropped: the whole conversation. The composer if unset. */
  dropZone?: RefObject<HTMLElement | null>;
  /**
   * The plus's Poll, Event and Task. Not in a thread's reply, whose cards
   * would land in the channel rather than the thread, nor a new message,
   * which has no conversation yet.
   */
  create?: ComposerCreate;
  /** Who `@` offers here: set, typing `@` opens the list. */
  mentions?: ComposerMentions | null;
  /**
   * The `@` and `+` picks in the draft, where its words are kept past this
   * composer (a channel's draft, a thread's): kept by whatever keeps the
   * words, in the same record (#6844). Given together or not at all.
   */
  draftPicks?: DraftPicks;
  onDraftPicksChange?: (picks: DraftPicks) => void;
  /** Send later, where the member may schedule here. */
  sendLater?: ComposerSendLater | null;
  /**
   * Slash commands, in a channel's own box: typing `/` lists them over the
   * field, and a typed one runs or opens its form. Elsewhere one is held.
   */
  slash?: ComposerSlash | null;
  /**
   * The card waiting in the box (`target` "card", #8187): its form open
   * again, a document's reach line, the pencil and the X, and its Send,
   * which rejects to keep the card and the words.
   */
  card?: ComposerCardControls | null;
}) {
  const field = useRef<HTMLTextAreaElement | null>(null);
  // Its width inside the page's gutters is the box's own.
  const { ref: root, width: boxWidth } = useElementWidth<HTMLDivElement>();
  const filePicker = useRef<HTMLInputElement | null>(null);
  const reasonId = useId();
  const mentionListId = useId();
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pickingGif, setPickingGif] = useState(false);
  const plusButton = useRef<HTMLButtonElement | null>(null);
  // The plus's menu opened the GIF picker or a form, so its close leaves
  // the focus there rather than handing it back to the plus.
  const handedOff = useRef(false);
  // A form picked from the plus opens once the menu has closed: opened
  // while the menu still holds the focus, its title couldn't take it.
  const opening = useRef<CreateKind | null>(null);
  const [dragging, setDragging] = useState(false);
  const staged = useStagedFiles(uploadTo, uploadThreadRootId);
  const gifs = useGifAvailability();
  const [held, setHeld] = useState<string | null>(null);
  // A Send later on its way: Send and the plus wait for its answer, so
  // nothing it took can go twice.
  const [scheduleOut, setScheduleOut] = useState(false);
  // Whether this composer is still on screen when a schedule answers.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // What a press on a grey Send said; drawn only while it is still why.
  const [said, setSaid] = useState<string | null>(null);
  // Said over the box once Send was pressed without it, until it is met.
  const [needsSaid, setNeedsSaid] = useState(false);
  if (!needs && needsSaid) setNeedsSaid(false);
  const editing = target?.kind === "edit" ? target : null;
  const forwarding = target?.kind === "forward" ? target : null;
  const answer = target?.kind === "ask" ? target : null;
  const cardWaiting = target?.kind === "card" ? target.card : null;
  // What Send carries with the note: a message to forward.
  const carrying = forwarding;
  // The words go as a note with what waits: never a command or a question.
  const noting = carrying !== null || cardWaiting !== null;
  // An edit, card or forward that didn't go says so once in an error toast
  // (#8544), with Try again where trying again can work: the card's own
  // Retry (#8187), none when it was refused and would be again (#8279).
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
  const removeCard = () => {
    card?.onRemove();
    field.current?.focus();
  };
  const askAccess = useChannelAskAccess();
  const askNames = mentions?.spacedNames ?? NO_NAMES;
  // While editing, the field holds the message being changed; the draft
  // waits underneath.
  const [editText, setEditText] = useState("");
  const [saving, setSaving] = useState(false);
  // A message newly picked for editing fills the field with its words, set
  // while rendering, as React's "adjusting state when a prop changes" does.
  const editingId = editing?.messageId ?? null;
  const [filledFor, setFilledFor] = useState<string | null>(null);
  // The words as the edit opened, so an unchanged Save just closes.
  const [editOpened, setEditOpened] = useState("");
  // The events, tasks and documents an edit's words already mention, read as
  // the labels a `+` pick writes (#6509, #6843), as an `@` name reads as the
  // name: the member edits words, not addresses, and an unchanged mention
  // saves as the same token.
  const linkLabelFor = useRecordMentionLabelFor();
  const [editSeed, setEditSeed] = useState<{
    scope: string;
    tasks: RecordMentionPick[];
    people: readonly MentionPick[];
    roles: readonly MentionRolePick[];
    /** Whether its picks were read with the chapter's names in. */
    rostered: boolean;
  } | null>(null);
  // The chapter's names, once they are in: an edit opened before them reads
  // its picks again when they come (#8371).
  const roster = {
    members: mentions?.members ?? [],
    roles: mentions?.roles ?? [],
  };
  const rostered = roster.members.length > 0 || roster.roles.length > 0;
  if (
    editing &&
    editingId === filledFor &&
    editSeed &&
    rostered &&
    !editSeed.rostered
  ) {
    setEditSeed({
      ...editSeed,
      ...editMentionPicks(
        editOpened,
        { mentioned: editing.mentioned, rolePicks: editing.rolePicks },
        roster,
      ),
      rostered: true,
    });
  }
  if (editingId !== filledFor) {
    setFilledFor(editingId);
    if (editing) {
      const shown = recordTokensAsLabels(
        editing.text,
        linkLabelFor,
        undefined,
        ownOrigins(),
      );
      setEditText(shown.text);
      setEditOpened(shown.text);
      setEditSeed({
        scope: editScope(editing.messageId),
        tasks: shown.picks,
        // The people and roles it already reached stay picks (#8371).
        ...editMentionPicks(
          shown.text,
          { mentioned: editing.mentioned, rolePicks: editing.rolePicks },
          roster,
        ),
        rostered,
      });
    }
  }
  const refreshTaskMentions = useRefreshTaskMentionsAfterSend(ownOrigins());
  // The draft as it is now, for a schedule's answer to read: the member may
  // have written again while it was out.
  const draftNow = useRef(draft);
  useEffect(() => {
    draftNow.current = draft;
  }, [draft]);
  const text = editing ? editText : draft;
  // A forward on its way: the field and the strip wait for its
  // answer, as today's Forward can't be closed while its request is out.
  // Otherwise a remove pressed then would look like a cancel the request
  // never heard, and words written meanwhile would be emptied with the note.
  const forwardOut =
    (saving && carrying !== null) || Boolean(answer && askPost?.posting);
  // Giving up a reply, an edit or a forward takes its line with it.
  const cancelTarget = () => {
    if (forwardOut) return;
    setHeld(null);
    onCancelTarget();
  };
  // The forms' rows, by the shared model; shown only where the composer
  // model says the plus may add.
  const formRows = create
    ? plusCreateRows(create.context, {
        replying: target?.kind === "reply",
        photosStaged: staged.files.length,
        cardWaiting: cardWaiting ? composerCardThing(cardWaiting) : null,
      })
    : [];
  // What shows, in what order, and what Send does: the shared model
  // (#7626), the phone's too. This shell computes none of it.
  const model = composerModel({
    text,
    files: staged.files.length,
    uploading: staged.uploading,
    failed: staged.failed,
    target: target?.kind ?? null,
    cardEditing: card?.editing ?? false,
    hold,
    needs,
    needsSaid,
    canSend: !scheduleOut,
    busy,
    sending:
      answer && askPost?.posting
        ? "post"
        : saving
          ? noting
            ? "forward"
            : "edit"
          : null,
    asking:
      ask !== null &&
      askAccess === "yes" &&
      askMentionQuestion(text, askNames) !== null,
    warned: Boolean(answer && askPost?.warned),
    held,
    said,
    dragging,
    adds: {
      photos: Boolean(uploadTo),
      gif: Boolean(onSendGif) && gifs.available,
      forms: formRows.length,
    },
    // Web's box has no mic or camera (#7627), and stays one row and grows
    // while it has the room. A narrow one (a phone-width window, a thread's
    // pane) puts its tools under the words while there are any (#8151).
    focused: text.length > 0,
    multiline: false,
    ...COMPOSER_SURFACES.web,
    stacks: boxWidth !== null && boxWidth < composerAnatomy.stackBelow,
    dictation: "idle",
    roomLeft: 0,
    dictated: false,
  });
  const takesPhotos = model.adds && Boolean(uploadTo);
  // A paste or a drop adds photos only where the plus's Photo would: never
  // beside a waiting card (#8187).
  const takesDrops = model.addsPhotos && Boolean(uploadTo);
  const takesGif = model.adds && Boolean(onSendGif) && gifs.available;
  // A picker that closed because GIFs went away (a thread went offline)
  // doesn't come back on its own when they return.
  if (!takesGif && pickingGif) setPickingGif(false);
  // Waiting in the box: kept while editing or forwarding, drawn again
  // after.
  const files = model.wordsOnly ? [] : staged.files;
  const createRows = model.adds ? formRows : [];

  // A strip opening, or a conversation changing, puts the cursor in the box.
  const targetKey = composerTargetKey(target);
  useEffect(() => {
    if (takesFocus) field.current?.focus();
  }, [targetKey, takesFocus]);
  // The line under a waiting card clears once its Invite worked (#8279). Its
  // button held the focus, and a removed button hands it to the page, so it
  // comes back to the box.
  const warnShown = Boolean(card?.warn);
  const warnWasShown = useRef(warnShown);
  useEffect(() => {
    const gone = warnWasShown.current && !warnShown;
    warnWasShown.current = warnShown;
    if (gone && document.activeElement === document.body) {
      field.current?.focus();
    }
  }, [warnShown]);
  // What waits now, for a send's answer to read: another message can be
  // picked while one is on its way.
  const waitingKey = useRef(targetKey);
  useEffect(() => {
    waitingKey.current = targetKey;
    failedSend.current?.waiting(targetKey);
  }, [targetKey]);

  // Grows with its lines, up to its cap, then scrolls.
  useEffect(() => {
    growField(field.current);
  }, [text]);

  const write = (next: string) => {
    setHeld(null);
    setChoosing(null);
    setSaid(null);
    if (editing) setEditText(next);
    else {
      onDraftChange(next);
      if (next.trim()) onTyping();
    }
  };

  const mention = useMentionList({
    field,
    text,
    write,
    mentions,
    scope: editing ? editScope(editing.messageId) : DRAFT_SCOPE,
    // Frapp's row, where Send would ask it (#7370).
    offersAsk:
      ask !== null && askAccess === "yes" && !editing && !carrying && !answer,
    seed: editSeed,
    draftPicks,
    onDraftPicksChange,
  });
  // Its picked @s drawn as the chips the message draws (#8370). A locked
  // field draws its own words, muted as it always is.
  const chips = model.fieldLocked ? NO_CHIPS : mention.chipsIn(text);

  // The `/` list (#7873): while the command word is typed in a channel's
  // own box, until Escape closes it for these words.
  const slashListId = useId();
  const [slashClosedFor, setSlashClosedFor] = useState<string | null>(null);
  const [slashCurrent, setSlashCurrent] = useState(0);
  const slashQuery =
    slash && !editing && !carrying && !answer ? slashListQuery(text) : null;
  const [slashQueryWas, setSlashQueryWas] = useState(slashQuery);
  if (slashQuery !== slashQueryWas) {
    setSlashQueryWas(slashQuery);
    setSlashCurrent(0);
  }
  const slashRows =
    slash && slashQuery !== null && text !== slashClosedFor
      ? slashListRows(slashQuery, slash.gate)
      : [];
  const slashOpen = slashRows.length > 0;
  const slashAt = Math.min(slashCurrent, slashRows.length - 1);
  const pickSlash = (command: SlashCommand) => {
    const next = `/${command.displayName ?? command.name} `;
    write(next);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(next.length, next.length);
    });
  };

  // A command that named several prospects (#5985): its choices over the
  // box, with the words and why back in it, until one is picked (Enter or a
  // click), Escape or Tab, a keystroke, or the box turns to something else
  // (an edit, a reply, a forward, an answer, a card). Never picked for the
  // member.
  const choiceListId = useId();
  const [choosingState, setChoosing] = useState<{
    command: SlashCommand;
    choices: DispatchChoices;
    at: number;
  } | null>(null);
  const choosable = Boolean(slash) && target === null && !carrying && !answer;
  if (choosingState && !choosable) setChoosing(null);
  const choosing = choosable ? choosingState : null;
  const closeChoices = () => {
    setChoosing(null);
    // Its "Pick one" goes with it: nothing is left to pick.
    setHeld(null);
  };
  const pickChoice = (choice: DispatchChoice) => {
    if (!choosing || !slash) return;
    setChoosing(null);
    // The same gate a typed command passes, now, not when it was typed.
    const refusal = slashRefusal(choosing.command, slash.gate, {
      files: staged.files.length,
      replying: false,
    });
    if (refusal) {
      setHeld(refusal);
      return;
    }
    runSlash(choosing.command, choice.args);
  };

  // A command on its way: the box cleared as it went, and its words come
  // back if it didn't run while the box is still empty.
  const slashOut = useRef(false);
  const runSlash = (command: SlashCommand, args: string) => {
    if (!slash || slashOut.current) return;
    slashOut.current = true;
    const words = text;
    const picks = mention.heldPicks();
    setHeld(null);
    setChoosing(null);
    setSaid(null);
    onDraftChange("");
    mention.clearPicks();
    draftNow.current = "";
    void slash
      .run(command, args)
      .then((answer) => {
        if (answer === null) return;
        if (mounted.current && draftNow.current === "") {
          onDraftChange(words);
          mention.restorePicks(picks);
          if (answer.choices) {
            setHeld(answer.failure);
            setChoosing({ command, choices: answer.choices, at: 0 });
            return;
          }
        }
        // Gone on (new words, another conversation), the choices can't open
        // over a box that isn't theirs, so it says to send it again.
        errorToast({
          line: answer.choices
            ? SLASH_WORDS.pickAgain(answer.choices.title)
            : answer.failure,
          track: "composer: failure",
        });
      })
      .finally(() => {
        slashOut.current = false;
      });
  };

  const submit = () => {
    // A press with nothing written says why nothing happened (#6678): the
    // word under the pointer alone never shows for a quick click.
    switch (model.send.press) {
      case "wait":
        return;
      case "needs":
        setHeld(null);
        setNeedsSaid(true);
        return;
      case "say":
        setSaid(model.send.why);
        return;
      case "send":
        break;
    }
    failedSend.current?.clear();
    if (editing) {
      // Nothing changed: it closes without a request, as the phone's does.
      if (editUnchanged(editOpened, editText)) {
        mention.clearPicks();
        onCancelTarget();
        return;
      }
      const of = targetKey;
      setSaving(true);
      const shown = editText.trim();
      const saved = mention.bodyFor(shown);
      void onSaveEdit(
        editing.messageId,
        saved,
        mention.picksFor(shown),
        mention.rolePicksFor(shown),
      )
        .then(() => {
          refreshTaskMentions(saved);
          mention.clearPicks();
          onCancelTarget();
        })
        // Still open, with why it didn't save.
        .catch((error: unknown) =>
          failedSend.current?.fail({
            of,
            ...composerSendFailure(COMPOSER_WORDS.editFailed, error),
            track: "composer: edit failed",
          }),
        )
        .finally(() => setSaving(false));
      return;
    }
    const shown = text.trim();
    // A lone `/` is no message, and a bare `/title` has nothing to title.
    const bare = noting || answer ? null : slashBareStep(shown);
    if (bare?.kind === "held") {
      setHeld(bare.line);
      return;
    }
    if (bare?.kind === "drop" && staged.files.length === 0) return;
    // `/title Rush week` is the message `# Rush week` (#6415): words, which
    // go as any message does, with their reply, files and mentions.
    const words =
      bare?.kind === "drop" ? "" : (titleCommandText(shown) ?? shown);
    // Each task picked from the `+` list goes out as its token.
    const sent = mention.bodyFor(words);
    if (answer) {
      // An answer posted for everyone here, with what is written going as
      // a message after it; the field keeps the words until it has posted.
      if (!askPost) return;
      // Words posted with it are for everyone: never a question for Frapp.
      const refusal = askElsewhereRefusal(text, askNames, askAccess, "note");
      if (refusal) {
        setHeld(refusal);
        return;
      }
      if (apiTextLength(sent) > CHAT_MESSAGE_CONTENT_MAX_LENGTH) {
        setHeld(
          tooLongRefusal("your message", CHAT_MESSAGE_CONTENT_MAX_LENGTH),
        );
        return;
      }
      setHeld(null);
      askPost.post(sent, mention.picksFor(words));
      return;
    }
    if (ask && !noting) {
      // A question for Frapp, asked and never posted (#4713). Each refusal
      // keeps the words and says what to change; while it isn't known
      // whether this member has Ask, it is held the same way, since posting
      // it could put the question in front of the channel.
      const reading = readChannelAsk({
        text,
        names: askNames,
        access: askAccess,
        attachments: staged.files.length,
        busy: ask.busy,
      });
      if (reading.kind === "refused") {
        setHeld(reading.reason);
        return;
      }
      if (reading.kind === "ask") {
        setHeld(null);
        setSaid(null);
        // A reply staged was context for a message that isn't being sent.
        if (target?.kind === "reply") onCancelTarget();
        ask.send(reading.question);
        onDraftChange("");
        mention.clearPicks();
        return;
      }
    }
    // A channel's own box runs its commands, or opens their forms (#7873).
    if (slash && !noting) {
      const step = slashStep({
        text: shown,
        gate: slash.gate,
        composer: {
          files: staged.files.length,
          replying: target?.kind === "reply",
        },
        formWhy: (kind) => formRows.find((row) => row.kind === kind)?.why,
        resolveMember: slash.resolveMember,
      });
      switch (step.kind) {
        case "held":
          setHeld(step.line);
          return;
        case "form":
          setHeld(null);
          setSaid(null);
          onDraftChange("");
          mention.clearPicks();
          create?.onOpen(step.form, step.seed ?? undefined);
          return;
        case "run":
          runSlash(step.command, step.args);
          return;
        case "words":
          break;
      }
    }
    const why = heldReason(
      text,
      askAccess,
      askNames,
      ask !== null && !noting,
      noting ? "note" : askElsewhere,
    );
    if (why) {
      setHeld(why);
      return;
    }
    if (cardWaiting) {
      if (!card) return;
      if (apiTextLength(sent) > CHAT_MESSAGE_CONTENT_MAX_LENGTH) {
        setHeld(
          tooLongRefusal("your message", CHAT_MESSAGE_CONTENT_MAX_LENGTH),
        );
        return;
      }
      const of = targetKey;
      setSaving(true);
      setHeld(null);
      void card
        .onSend(sent, mention.picksFor(words))
        .then(() => {
          // The card and its note went together; the host lets the card go.
          refreshTaskMentions(sent);
          onDraftChange("");
          mention.clearPicks();
        })
        // Both stay, with why, and nothing was made (#8187).
        .catch((error: unknown) => {
          failedSend.current?.fail({
            of,
            ...composerCardFailure(error),
            track: "composer: card failed",
          });
        })
        .finally(() => setSaving(false));
      return;
    }
    if (carrying) {
      if (!onForward) return;
      // Said here, in the API's own words for a field past its limit: its
      // refusal would read as the message itself being unforwardable.
      if (apiTextLength(sent) > CHAT_MESSAGE_CONTENT_MAX_LENGTH) {
        setHeld(
          tooLongRefusal("your message", CHAT_MESSAGE_CONTENT_MAX_LENGTH),
        );
        return;
      }
      const of = targetKey;
      setSaving(true);
      void onForward(carrying.messageId, sent, mention.picksFor(words))
        .then(() => {
          // The note went with it. The strip goes only if it still holds
          // what was sent, never one picked while this was on its way, as
          // the phone's does.
          refreshTaskMentions(sent);
          onDraftChange("");
          mention.clearPicks();
          if (waitingKey.current === of) onCancelTarget();
        })
        // Still waiting, with why it didn't go, in the words today's
        // Forward says it in.
        .catch((error: unknown) =>
          failedSend.current?.fail({
            of,
            ...forwardFailure(error),
            track: "composer: forward failed",
          }),
        )
        .finally(() => setSaving(false));
      return;
    }
    if (
      onSend(
        sent,
        staged.ready,
        mention.picksFor(words),
        mention.rolePicksFor(words),
      ) !== false
    ) {
      setHeld(null);
      setSaid(null);
      refreshTaskMentions(sent);
      onDraftChange("");
      staged.clear();
      mention.clearPicks();
    }
  };
  useEffect(() => {
    sendNow.current = submit;
  });

  // Send later, for a new message or a reply once there is something to
  // send: never an edit, a forward, a card or an answer to post.
  const laterShown =
    sendLater !== null &&
    model.send.state === "ready" &&
    (target === null || target.kind === "reply");
  const scheduling = useRef(false);
  const scheduleAt = (at: Date): Promise<void> => {
    if (!sendLater) return Promise.resolve();
    const shown = text.trim();
    const titled = titleCommandText(shown) ?? shown;
    const sent = mention.bodyFor(titled);
    const replyToId = target?.kind === "reply" ? target.messageId : null;
    const of = targetKey;
    // What the box held, put back whole if it fails: the words, their
    // picks and the files, cleared together as today's composer does.
    const picks = mention.heldPicks();
    let taken: StagedFile[] = [];
    return scheduleFromComposer({
      sendLater,
      inFlight: scheduling,
      hold: setScheduleOut,
      refusal: sendLaterRefusal({
        text: shown,
        files: staged.files.length,
        uploading: staged.uploading,
        command: slashCommandOf(shown) !== null,
        // A question for Frapp is never posted (#4713); while it isn't
        // known whether this member has Ask, it is held the same way.
        asksFrapp:
          askAccess !== "no" && askMentionQuestion(shown, askNames) !== null,
        offline: sendLater.offline,
      }),
      send: {
        text: sent,
        attachments: staged.ready,
        mentionPicks: mention.picksFor(titled),
        rolePicks: mention.rolePicksFor(titled),
        replyToId,
      },
      at,
      words: shown,
      clear: () => {
        setHeld(null);
        setSaid(null);
        onDraftChange("");
        mention.clearPicks();
        taken = staged.take();
        // Read as empty at once: an answer may come before the box draws.
        draftNow.current = "";
      },
      untouched: () => draftNow.current === "" && staged.waitingNow() === 0,
      restore: () => {
        onDraftChange(text);
        mention.restorePicks(picks);
        staged.putBack(taken);
      },
      discard: () => staged.drop(taken),
      shown: () => mounted.current,
      report: (line, { lasting }) =>
        errorToast({ line, track: "composer: schedule failed", lasting }),
      scheduled: () => {
        staged.drop(taken);
        refreshTaskMentions(sent);
      },
      replyStaged: () => waitingKey.current === of,
      cancelReply: onCancelTarget,
    });
  };

  const addFiles = (picked: readonly File[]) => {
    setHeld(null);
    setSaid(null);
    staged.add(picked);
    field.current?.focus();
  };

  // A paste that carries files and no words of its own (a screenshot, a
  // copied image) adds them as a pick would; any other paste is words.
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!takesDrops) return;
    const pasted = filesFromClipboard(event.clipboardData);
    if (pasted.length === 0) return;
    event.preventDefault();
    addFiles(pasted);
  };

  const sendGif = (gif: Parameters<typeof gifToSend>[0]) => {
    const picked = gifToSend(gif, gifs.provider);
    // In a channel's own box a GIF waits as a card, to go with words.
    if (card?.onStageGif && (target === null || cardWaiting?.kind === "gif")) {
      card.onStageGif(picked);
    } else onSendGif?.(picked);
    setSaid(null);
    requestAnimationFrame(() => field.current?.focus());
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // A command's choices, while open, have the arrows, Enter and Escape.
    // Tab closes them and moves on as ever: a pick runs a write, so only
    // Enter or a click makes one.
    if (choosing && !event.nativeEvent.isComposing) {
      const count = choosing.choices.options.length;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const by = event.key === "ArrowDown" ? 1 : -1;
        setChoosing({ ...choosing, at: (choosing.at + by + count) % count });
        return;
      }
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        const choice = choosing.choices.options[choosing.at];
        if (choice) pickChoice(choice);
        return;
      }
      if (event.key === "Tab") {
        closeChoices();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        closeChoices();
        return;
      }
    }
    // The `/` list, while open, has the arrows, Enter, Tab and Escape.
    if (slashOpen && !event.nativeEvent.isComposing) {
      const step = (by: number) =>
        setSlashCurrent((slashAt + by + slashRows.length) % slashRows.length);
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        step(event.key === "ArrowDown" ? 1 : -1);
        return;
      }
      const row = slashRows[slashAt];
      // Enter on a command already typed in full runs it, as Send would.
      const typedInFull =
        event.key === "Enter" &&
        row !== undefined &&
        (row.displayName ?? row.name) === slashQuery;
      if (
        (event.key === "Enter" || event.key === "Tab") &&
        !event.shiftKey &&
        !typedInFull
      ) {
        event.preventDefault();
        if (row) pickSlash(row);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setSlashClosedFor(text);
        return;
      }
    }
    // The `@` or `+` list, while open, has the arrows, Enter, Tab and Escape.
    if (mention.onKeyDown(event)) return;
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submit();
    } else if (event.key === "Escape" && target && !cardWaiting) {
      event.preventDefault();
      cancelTarget();
    }
  };

  const insertEmoji = (emoji: string) => {
    const node = field.current;
    const start = node?.selectionStart ?? text.length;
    const end = node?.selectionEnd ?? text.length;
    write(text.slice(0, start) + emoji + text.slice(end));
    requestAnimationFrame(() => {
      node?.focus();
      node?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  // Files dragged over the conversation: it says where they go, and a drop
  // adds them. Listened for on the zone itself, which is the conversation's
  // whole pane, not just this row.
  const addRef = useRef(addFiles);
  useEffect(() => {
    addRef.current = addFiles;
  });
  useEffect(() => {
    const zone = dropZone?.current ?? root.current;
    if (!zone || !takesDrops) return;
    let depth = 0;
    const carriesFiles = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes("Files");
    const enter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      depth += 1;
      setDragging(true);
    };
    const over = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const leave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      addRef.current(Array.from(event.dataTransfer?.files ?? []));
    };
    zone.addEventListener("dragenter", enter);
    zone.addEventListener("dragover", over);
    zone.addEventListener("dragleave", leave);
    zone.addEventListener("drop", drop);
    return () => {
      zone.removeEventListener("dragenter", enter);
      zone.removeEventListener("dragover", over);
      zone.removeEventListener("dragleave", leave);
      zone.removeEventListener("drop", drop);
      setDragging(false);
    };
  }, [root, dropZone, takesDrops]);

  const gifAdds =
    model.addsCards || (model.adds && cardWaiting?.kind === "gif");
  const addEntries: MenuEntry[] = [
    ...(takesPhotos
      ? [
          {
            label: COMPOSER_WORDS.photo,
            icon: <S.photo />,
            // One card per message, and never photos with it (#8187).
            disabled: !model.addsPhotos,
            detail: cardWaiting
              ? COMPOSER_CARD_WORDS.sendFirst(composerCardThing(cardWaiting))
              : undefined,
            onSelect: () => filePicker.current?.click(),
          },
        ]
      : []),
    ...(takesGif
      ? [
          {
            label: COMPOSER_WORDS.gif,
            icon: <GifSymbol />,
            // Another GIF replaces a waiting GIF; any other card holds it.
            disabled: !gifAdds,
            detail:
              cardWaiting && !gifAdds
                ? COMPOSER_CARD_WORDS.sendFirst(composerCardThing(cardWaiting))
                : undefined,
            // The menu keeps the focus off its button as it closes (below),
            // so the picker's search holds it.
            onSelect: () => {
              handedOff.current = true;
              setPickingGif(true);
            },
          },
        ]
      : []),
    ...createRows.map(({ kind, label, why }): MenuEntry => ({
      label,
      track: "composer: label",
      icon: CREATE_ICONS[kind],
      detail:
        why ?? (create?.drafts.has(kind) ? CREATE_CARD_WORDS.draft : undefined),
      disabled: why !== null,
      onSelect: () => {
        handedOff.current = true;
        opening.current = kind;
      },
    })),
  ];

  let plus: ReactNode = null;
  // Where a GIF is all the plus holds, it opens the picker itself rather
  // than a menu of one.
  if (model.plus === "menu") {
    plus = (
      <Menu
        open={adding}
        onOpenChange={setAdding}
        side="top"
        align="start"
        label={COMPOSER_WORDS.add}
        entries={addEntries}
        onCloseAutoFocus={(event) => {
          if (!handedOff.current) return;
          handedOff.current = false;
          event.preventDefault();
          const kind = opening.current;
          opening.current = null;
          if (kind) create?.onOpen(kind);
        }}
        trigger={
          <IconButton label={COMPOSER_WORDS.add} quietLabel corner="flush">
            <PlusGlyph aria-hidden="true" />
          </IconButton>
        }
      />
    );
  } else if (model.plus === "gif") {
    plus = (
      <IconButton
        ref={plusButton}
        label={COMPOSER_WORDS.sendGif}
        corner="flush"
        aria-expanded={pickingGif}
        onClick={() => setPickingGif((open) => !open)}
      >
        <PlusGlyph aria-hidden="true" />
      </IconButton>
    );
  }

  // The box: the photos waiting at its top (#8179), then the row of the
  // plus, the words and Send. The row is always the same element, so the
  // field never remounts as photos come and go. Stacked (#8151), that same
  // row wraps, with the words first on a line of their own and the plus moved
  // to after them, so the field keeps its focus and cursor as the box changes
  // shape.
  const stacked = model.shape === "stacked";
  // The words start at the same place either way: past the box's inset.
  const insetStart = plus !== null || stacked;
  const box = (
    <div
      data-part="box"
      data-shape={model.shape}
      className={cn(
        "fr:relative fr:flex fr:min-h-composer fr:flex-col fr:justify-end fr:gap-composer-upload-gap fr:rounded-composer fr:border fr:bg-fill-field fr:py-composer-inset fr:pr-composer-inset fr:focus-within:border-control-mark",
        insetStart ? "fr:pl-composer-inset" : "fr:pl-composer-field-start",
        dragging ? "fr:border-control-mark" : "fr:border-field-edge",
      )}
    >
      {choosing ? (
        <SlashChoiceList
          id={choiceListId}
          choices={choosing.choices}
          current={choosing.at}
          onPick={pickChoice}
        />
      ) : slashOpen ? (
        <SlashList
          id={slashListId}
          rows={slashRows}
          current={slashAt}
          onPick={pickSlash}
        />
      ) : null}
      {mention.open ? (
        <MentionList
          id={mentionListId}
          rows={mention.rows}
          current={mention.current}
          mentions={mentions}
          onPick={mention.pick}
        />
      ) : null}
      {model.card && cardWaiting ? (
        cardWaiting.face.picture ? (
          <WaitingGif
            card={cardWaiting}
            picture={cardWaiting.face.picture}
            popKey={composerCardKey(cardWaiting)}
            picking={pickingGif}
            sending={saving}
            under={insetStart ? "plus" : "words"}
            onChange={takesGif ? () => setPickingGif(true) : null}
            onRemove={removeCard}
          />
        ) : (
          <WaitingCard
            card={cardWaiting}
            popKey={composerCardKey(cardWaiting)}
            editing={card?.editing ?? false}
            sending={saving}
            warn={card?.warn ?? null}
            onEdit={() => card?.onEdit()}
            onRemove={removeCard}
          />
        )
      ) : null}
      {model.uploads ? (
        <ComposerUploads
          files={files}
          under={insetStart ? "plus" : "words"}
          onRemove={(key) => {
            staged.remove(key);
            field.current?.focus();
          }}
          onRetry={staged.retry}
        />
      ) : null}
      <div
        data-part="row"
        className={cn(
          "fr:flex fr:items-end fr:gap-x-composer-gap",
          stacked && "fr:flex-wrap fr:gap-y-composer-row-gap",
        )}
      >
        {/* Before the words in one row and after them stacked, so Tab moves
            in the order drawn. The field keeps its own place either way. */}
        {stacked ? null : plus}
        {takesPhotos ? (
          <input
            ref={filePicker}
            type="file"
            accept={`image/*,${acceptAttribute("video")}`}
            multiple
            hidden
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              const picked = Array.from(event.target.files ?? []);
              event.target.value = "";
              addFiles(picked);
            }}
          />
        ) : null}
        {/* The field and the layer that draws its picks as chips, in one
            box of their own, so the layer stands exactly on the field. */}
        <div
          className={cn(
            "fr:relative fr:flex fr:min-w-0 fr:self-center",
            stacked ? "fr:basis-full fr:px-3.5" : "fr:flex-1",
          )}
        >
          <textarea
            ref={field}
            data-grows
            rows={1}
            value={text}
            readOnly={model.fieldLocked}
            aria-busy={model.fieldLocked || undefined}
            aria-label={placeholder}
            placeholder={
              cardWaiting ? COMPOSER_CARD_WORDS.placeholder : placeholder
            }
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
              mention.typed(event.target.value, event.target.selectionEnd);
              write(event.target.value);
            }}
            {...mention.fieldProps}
            aria-autocomplete="list"
            aria-controls={
              choosing
                ? choiceListId
                : slashOpen
                  ? slashListId
                  : mention.open
                    ? mentionListId
                    : undefined
            }
            aria-activedescendant={
              choosing
                ? slashChoiceId(choiceListId, choosing.at)
                : slashOpen && slashRows[slashAt]
                  ? slashOptionId(slashListId, slashRows[slashAt])
                  : mention.activeRow
                    ? mentionOptionId(mentionListId, mention.activeRow)
                    : undefined
            }
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            style={fieldChipsStyle(chips)}
            className="fr:block fr:max-h-composer-field-max fr:w-full fr:resize-none fr:border-0 fr:bg-transparent fr:py-composer-field-pad fr:text-body-large fr:text-text fr:outline-none fr:read-only:text-text-muted fr:placeholder:truncate fr:placeholder:text-text-faint"
          />
          <FieldChips
            field={field}
            words={text}
            chips={chips}
            roles={mentions?.roles ?? NO_ROLES}
          />
        </div>
        {stacked ? plus : null}
        {/* Under the words, the plus is at the start and the rest at the end. */}
        {stacked ? <span aria-hidden="true" className="fr:flex-1" /> : null}
        <EmojiPicker
          open={picking}
          onOpenChange={setPicking}
          onPick={insertEmoji}
          trigger={
            <IconButton label={COMPOSER_WORDS.emoji}>
              <S.status aria-hidden="true" />
            </IconButton>
          }
        />
        {/* Mounted while a schedule is out too, so its custom time's
          dialog stays open, with why, if it fails. */}
        {sendLater ? (
          <SendLater offered={laterShown} onPick={scheduleAt} />
        ) : null}
        <SendButton
          track="composer: send label"
          label={model.send.label}
          blocked={model.send.state === "off"}
          reason={model.send.why}
          reasonId={reasonId}
          reasonShown={
            model.send.why !== null && model.status.includes(model.send.why)
          }
          glyph={model.send.glyph}
          onClick={submit}
        />
        {/* Send's reason, read with it whether or not the word is showing. */}
        <span id={reasonId} hidden>
          {model.send.why}
        </span>
      </div>
    </div>
  );

  // Each part over the box, in the model's order (#7626): the phone draws
  // the same ones in the same order.
  const parts: Record<ComposerPart, ReactNode> = {
    drop: (
      <p
        key="drop"
        data-part="drop"
        role="status"
        className="fr:m-0 fr:mb-composer-lines fr:pl-5 fr:text-meta fr:text-text-muted"
      >
        {COMPOSER_WORDS.dropHere}
      </p>
    ),
    // Web has no mic (#5276; Paul, 2026-11-21), so nothing is dictated here.
    dictated: null,
    target:
      target && target.kind !== "card" ? (
        <div
          key="target"
          data-part="target"
          className="fr:mb-composer-lines fr:flex fr:items-center fr:gap-2 fr:pl-4"
        >
          <div className="fr:min-w-0 fr:flex-1 fr:border-l-2 fr:border-line-strong fr:pl-2">
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {target.kind === "edit" ? (
                COMPOSER_WORDS.editing
              ) : target.kind === "ask" ? (
                <>
                  {ASK_MENTION_NAME}
                  {" · "}
                  <span className="fr:font-semibold fr:text-text">
                    {target.question}
                  </span>
                </>
              ) : target.name === null ? (
                COMPOSER_WORDS.forwarding
              ) : (
                <>
                  {target.kind === "reply"
                    ? COMPOSER_WORDS.replyingTo
                    : COMPOSER_WORDS.forwardingFrom}{" "}
                  {/* A reply's author as its quote will draw them (#8205). */}
                  {target.kind === "reply" && target.author ? (
                    <span className="fr:mr-reply-gap fr:inline-block fr:align-middle">
                      <Face
                        size="tiny"
                        name={target.name}
                        src={
                          typeof target.author.src === "string"
                            ? target.author.src
                            : null
                        }
                        tint={target.author.tint}
                      />
                    </span>
                  ) : null}
                  <span
                    className="fr:font-semibold fr:text-text"
                    style={
                      target.kind === "reply" && target.author?.roleColor
                        ? { color: target.author.roleColor }
                        : undefined
                    }
                  >
                    <EmojiText text={target.name} />
                  </span>
                </>
              )}
            </p>
            {target.kind !== "edit" ? (
              <p className="fr:m-0 fr:truncate fr:text-meta fr:text-text-faint">
                <EmojiText text={target.text} />
              </p>
            ) : null}
            {target.kind === "ask"
              ? askPost?.lines.map((line) => (
                  <p
                    key={line}
                    className="fr:m-0 fr:mt-1 fr:text-meta fr:text-text"
                  >
                    {line}
                  </p>
                ))
              : null}
          </div>
          <IconButton
            label={
              target.kind === "reply"
                ? COMPOSER_WORDS.stopReplying
                : target.kind === "forward"
                  ? COMPOSER_WORDS.stopForwarding
                  : target.kind === "ask"
                    ? ASK_POST_COPY.cancel
                    : COMPOSER_WORDS.stopEditing
            }
            size="small"
            aria-disabled={forwardOut || undefined}
            onClick={cancelTarget}
          >
            <RemoveGlyph aria-hidden="true" />
          </IconButton>
        </div>
      ) : null,
    status: (
      <div
        key="status"
        data-part="status"
        role="status"
        className="fr:mb-composer-lines fr:pl-5"
      >
        {model.status.map((line) => (
          <p key={line} className="fr:m-0 fr:text-meta fr:text-text-muted">
            {line}
          </p>
        ))}
      </div>
    ),
    // Always the same wrapper, so the field never remounts (losing its
    // focus and cursor) when GIFs become available or a thread goes
    // offline: only whether the picker can open changes.
    box: (
      <GifPicker
        key="box"
        anchor={box}
        open={takesGif && pickingGif}
        onOpenChange={setPickingGif}
        provider={gifs.provider}
        onPick={sendGif}
        // The plus that toggles it is inside the field it floats from, so a
        // press there isn't a press outside, and a close puts the cursor
        // back in the field.
        keepOpenOn={plusButton}
        onClosed={() => field.current?.focus()}
      />
    ),
  };

  return (
    <div
      ref={root}
      // A toast sits above it (the kit's `Toaster`).
      data-toast-clears=""
      className={cn("fr:shrink-0", className)}
    >
      {model.parts.map((part) => parts[part])}
    </div>
  );
}

/** No chapter names read yet: `@Frapp` is read on its own. */
const NO_NAMES: readonly string[] = [];
const NO_ROLES: readonly MentionRoleRow[] = [];
const NO_CHIPS: readonly PickedMentionSpan[] = [];

/**
 * Why a send is held: a slash command where none runs (a thread's reply, a
 * forward's note, New message), or a question for Frapp where it can't be
 * asked. Never posted as words,
 * since the channel would see them as a message.
 *
 * `asks` says this composer asks a question itself (a channel's, which reads
 * it first); elsewhere (`where`: a thread's reply, a forward's or a
 * card's note, New message) there is nowhere to draw the answer, so a member with
 * Ask, or one not known yet, is told where to ask instead
 * (`askElsewhereRefusal`).
 */
export function heldReason(
  text: string,
  access: AskAccess = "no",
  names: readonly string[] = NO_NAMES,
  asks = false,
  where: "reply" | "note" | "new" = "reply",
): string | null {
  const command = slashElsewhereLine(text);
  if (command) return command;
  if (asks) return null;
  return askElsewhereRefusal(text, names, access, where);
}

/** Said in place of the composer where the member can't post. */
export function ComposerClosed({ line }: { line: string }) {
  return (
    <p className="fr:m-0 fr:shrink-0 fr:px-pane-pad fr:pt-3.5 fr:pb-6 fr:text-center fr:text-meta fr:text-text-muted">
      {line}
    </p>
  );
}

/**
 * The box in the composer's place while the member is timed out or muted
 * where they are (#8299, `composerHold`): the composer's own box, with what
 * holds it and how long is left, and no plus or Send. The draft stays with
 * the conversation, so it is back in the box when this goes.
 */
export function ComposerHeld({
  hold,
  className = COMPOSER_PLACE_CLASS,
}: {
  hold: ComposerHold;
  className?: string;
}) {
  const Glyph = hold.kind === "timeout" ? S.time : S.mute;
  return (
    <div className={cn("fr:shrink-0", className)}>
      <div
        role="status"
        aria-label={hold.label}
        data-part="held"
        className={cn(
          "fr:flex fr:items-center fr:gap-2.5 fr:px-composer-field-start",
          COMPOSER_BOX_CLASS,
        )}
      >
        <Glyph
          aria-hidden="true"
          className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
        />
        <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-body fr:font-semibold fr:text-text">
          {hold.title}
        </span>
        {hold.detail ? (
          <span className="fr:shrink-0 fr:text-body fr:tabular-nums fr:text-text-muted">
            {hold.detail}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** The scope of an edit's picks. */
const editScope = (messageId: string) => `edit:${messageId}`;
