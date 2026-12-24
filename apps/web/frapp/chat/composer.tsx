"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import type { OutboxAttachment } from "@repo/chat-core/adapters";
import {
  composerModel,
  type ComposerPart,
} from "@repo/chat-core/composer-model";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import { plusCreateRows } from "@repo/chat-core/plus-menu";
import {
  gifToSend,
  useGifAvailability,
  type AskPostInComposer,
  type ComposerSendLater,
  type GifToSend,
} from "@repo/hooks";
import {
  acceptAttribute,
  askMentionQuestion,
  COMPOSER_WORDS,
  type DraftPicks,
  type MentionPick,
  type MentionRolePick,
  type PickedMentionSpan,
  COMPOSER_CARD_WORDS,
} from "@repo/validation";
import { composerAnatomy } from "@repo/theme/tokens";
import { COMPOSER_SURFACES } from "@repo/chat-core/composer-states";
import { cn } from "../ui/cn";
import { COMPOSER_PLACE_CLASS } from "./composer-look";
import { useElementWidth } from "../ui/element-width";
import { growField } from "../ui/grow-field";
import { dismissToast, errorToast } from "../ui/toast";
import { IconButton } from "../ui/icon-button";
import { SendButton } from "../ui/send-button";
import { EmojiPicker } from "./emoji-picker";
import { GifPicker } from "./gif-picker";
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
import {
  type ComposerToasts,
  useComposerSend,
  useComposerState,
} from "@repo/hooks/use-composer";
import { composerQuote } from "@repo/chat-core/composer-quote";
import { ComposerUploads } from "./composer-uploads";
import { ComposerQuote } from "./composer-quote";
import { WaitingCard } from "./composer-card";
import { WaitingGif } from "./composer-gif";
import type { WaitingCardWarn } from "@repo/hooks/use-event-reach";
import {
  composerCardKey,
  composerCardThing,
} from "@repo/chat-core/composer-card";
import { useStagedFiles } from "./staged-files";
import { ownOrigins } from "./own-link";
import { SendLater } from "./send-later";
import { type ComposerCreate, useComposerPlusButton } from "./composer-plus";
import { type ComposerSlash, useComposerSlash } from "./use-composer-slash";
import { useIncomingFiles } from "./use-incoming-files";
import { useChannelAskAccess } from "../ask/ask-in-channel";

/**
 * The composer (R6Composer, R15Messages): one row that grows with what is
 * written, an emoji button, and a round send that stays grey, and says why,
 * while there is nothing to send. Enter sends, Shift+Enter starts a new
 * line, and Escape stops replying or editing.
 *
 * At its top, a quote says what the next send does (`ComposerQuote`, Paul,
 * 2026-12-22, #8755): answer a message (its
 * sender and words), or change your own (with a check to save). Your draft
 * is kept per conversation while you edit, and comes back after.
 *
 * A message picked to forward here (#6524) waits in the same place, with a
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
 * has gone is a toast with the words (`scheduleFromComposer`). A reply
 * leaves the box once it is scheduled.
 *
 * A role picked from the `@` list is held by its saved id (#7614) and goes
 * with the send, the edit and a scheduled message as a role pick.
 *
 * An answer staged to post for everyone here (`askPost`) waits in the box
 * like a forward, with what not everyone here can open, and Send posts it;
 * words written with it go as a message after it.
 *
 * What shows, in what order, and what Send does is the shared composer
 * model (`@repo/chat-core/composer-model`, #7626), the phone's too, and
 * every size and colour is the composer's anatomy (`composerAnatomy`): this
 * file draws them. What the field holds and what a send does is
 * `@repo/hooks/use-composer`, the phone's too. Lines about the send (a hold,
 * what it needs, why a press didn't go) sit over the box, as the phone's
 * do.
 */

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
   * the box keeps them. A promise of `false` says the send couldn't be
   * queued, and what the box held comes back unless something new is in it.
   */
  onSend: (
    text: string,
    attachments: OutboxAttachment[],
    /** The people picked from the `@` list that the words still name. */
    mentionPicks: MentionPick[],
    /** The roles picked from the `@` list that the words still name. */
    rolePicks: MentionRolePick[],
  ) => void | false | Promise<boolean>;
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
   * The answer waiting in the box to be posted here (`target` "ask"):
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
  const [pickingGif, setPickingGif] = useState(false);
  const plusButton = useRef<HTMLButtonElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const staged = useStagedFiles(uploadTo, uploadThreadRootId);
  const gifs = useGifAvailability();
  const askAccess = useChannelAskAccess();
  const askNames = mentions?.spacedNames ?? NO_NAMES;
  const composer = useComposerState({
    target,
    draft,
    onDraft: onDraftChange,
    roster: {
      members: mentions?.members ?? [],
      roles: mentions?.roles ?? [],
    },
    origins: ownOrigins(),
    needs,
    heldFor: "",
    toasts: COMPOSER_TOASTS,
  });
  const { text, targetKey, hold: setHeld, say: setSaid } = composer;
  const editing = target?.kind === "edit" ? target : null;
  const forwarding = target?.kind === "forward" ? target : null;
  const answer = target?.kind === "ask" ? target : null;
  const cardWaiting = target?.kind === "card" ? target.card : null;
  // What Send carries with the note: a message to forward.
  const carrying = forwarding;
  const removeCard = () => {
    card?.onRemove();
    field.current?.focus();
  };
  // The picks an edit's field starts from.
  const { edit } = composer;
  const editSeed = useMemo(
    () =>
      edit && {
        scope: editScope(edit.of),
        tasks: [...edit.links],
        people: edit.people,
        roles: edit.roles,
      },
    [edit],
  );
  // A forward on its way: the field and the quote wait for its
  // answer, as today's Forward can't be closed while its request is out.
  // Otherwise a remove pressed then would look like a cancel the request
  // never heard, and words written meanwhile would be emptied with the note.
  // The field waits even if a reply takes the quote's place meanwhile, since
  // the words in it are the note (#8849).
  const forwardOut =
    composer.sending === "forward" || askPost?.posting === true;
  const quoteWaits = forwardOut && (carrying !== null || answer !== null);
  // Giving up a reply, an edit or a forward takes its line with it.
  const cancelTarget = () => {
    if (quoteWaits) return;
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
    needsSaid: composer.needsSaid,
    canSend: !composer.scheduleOut,
    busy,
    sending: askPost?.posting ? "post" : composer.sending,
    asking:
      ask !== null &&
      askAccess === "yes" &&
      askMentionQuestion(text, askNames) !== null,
    warned: Boolean(answer && askPost?.warned),
    held: composer.held,
    said: composer.said,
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

  // A reply or an edit starting, or a conversation changing, puts the cursor
  // in the box.
  // Each pick is a target of its own, so Reply picked again on the message
  // already waiting counts too. A card's target is made as it is drawn, so a
  // card goes by its key.
  const started = target?.kind === "card" ? targetKey : target;
  useEffect(() => {
    if (takesFocus) field.current?.focus();
  }, [started, takesFocus]);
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
  // Grows with its lines, up to its cap, then scrolls.
  useEffect(() => {
    growField(field.current);
  }, [text]);

  const write = (next: string) => {
    slashBox.dropChoices();
    composer.write(next);
    if (!editing && next.trim()) onTyping();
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

  const slashBox = useComposerSlash({
    slash,
    target,
    text,
    write,
    field,
    files: staged.files.length,
    composer,
    picks: mention,
    onDraftChange,
  });

  const { send, laterShown, scheduleAt } = useComposerSend(composer, {
    model,
    picks: mention,
    files: {
      count: staged.files.length,
      uploading: staged.uploading,
      ready: staged.ready,
      take: staged.take,
      putBack: staged.putBack,
      drop: staged.drop,
      waitingNow: staged.waitingNow,
    },
    names: askNames,
    ask: {
      access: askAccess,
      asks: ask !== null,
      busy: ask?.busy ?? false,
      where: askElsewhere,
    },
    onAsk: ask?.send,
    askPost,
    commands: {
      slash,
      formWhy: (kind) => formRows.find((row) => row.kind === kind)?.why,
    },
    onStep: (step) => {
      if (step.kind === "run") {
        slashBox.run(step.command, step.args);
        return;
      }
      setHeld(null);
      setSaid(null);
      onDraftChange("");
      mention.clearPicks();
      create?.onOpen(step.form, step.seed ?? undefined);
    },
    onSend: ({ body, mentionPicks, rolePicks }) => {
      const picks = mention.heldPicks();
      const sent = onSend(body, staged.ready, mentionPicks, rolePicks);
      if (sent === false) return false;
      composer.emptyDraft();
      if (!sent) {
        staged.clear();
        return;
      }
      const files = staged.take();
      void sent.then((queued) => {
        const comesBack =
          !queued &&
          composer.isShown() &&
          composer.isEmptyNow() &&
          staged.waitingNow() === 0;
        if (!comesBack) {
          staged.drop(files);
          return;
        }
        staged.putBack(files);
        onDraftChange(text);
        mention.restorePicks(picks);
      });
    },
    onSaveEdit,
    onSendCard: card?.onSend,
    onForward,
    onCancelTarget,
    sendLater,
  });
  const submit = () => {
    if (model.send.press === "needs") setHeld(null);
    send();
  };

  const addFiles = (picked: readonly File[]) => {
    setHeld(null);
    setSaid(null);
    staged.add(picked);
    field.current?.focus();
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
    // A list open over the field has the arrows, Enter, Tab and Escape.
    if (slashBox.onKeyDown(event)) return;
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

  const { onPaste } = useIncomingFiles({
    zone: dropZone,
    box: root,
    takes: takesDrops,
    onDragging: setDragging,
    onFiles: addFiles,
  });

  const plus = useComposerPlusButton({
    model,
    cardWaiting,
    takesPhotos,
    takesGif,
    forms: createRows,
    create,
    button: plusButton,
    pickingGif,
    onPickingGif: setPickingGif,
    onPhoto: () => filePicker.current?.click(),
  });

  // The box: the photos waiting at its top (#8179), then the row of the
  // plus, the words and Send. The row is always the same element, so the
  // field never remounts as photos come and go. Stacked (#8151), that same
  // row wraps, with the words first on a line of their own and the plus moved
  // to after them, so the field keeps its focus and cursor as the box changes
  // shape.
  const stacked = model.shape === "stacked";
  // The words start at the same place with or without the plus beside them,
  // so a quote's words stand over them: past the box's inset.
  const insetStart = plus !== null || stacked || model.quote;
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
      {slashBox.list}
      {mention.open ? (
        <MentionList
          id={mentionListId}
          rows={mention.rows}
          current={mention.current}
          mentions={mentions}
          onPick={mention.pick}
        />
      ) : null}
      {model.quote && target && target.kind !== "card" ? (
        <ComposerQuote
          quote={composerQuote(target)}
          notes={target.kind === "ask" ? (askPost?.lines ?? []) : []}
          waits={quoteWaits}
          onRemove={cancelTarget}
        />
      ) : null}
      {model.card && cardWaiting ? (
        cardWaiting.face.picture ? (
          <WaitingGif
            card={cardWaiting}
            picture={cardWaiting.face.picture}
            popKey={composerCardKey(cardWaiting)}
            picking={pickingGif}
            sending={composer.sending === "forward"}
            under={insetStart ? "plus" : "words"}
            onChange={takesGif ? () => setPickingGif(true) : null}
            onRemove={removeCard}
          />
        ) : (
          <WaitingCard
            card={cardWaiting}
            popKey={composerCardKey(cardWaiting)}
            editing={card?.editing ?? false}
            sending={composer.sending === "forward"}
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
            stacked
              ? "fr:basis-full fr:px-3.5"
              : insetStart && plus === null
                ? "fr:flex-1 fr:pl-3.5"
                : "fr:flex-1",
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
              slashBox.popup?.controls ??
              (mention.open ? mentionListId : undefined)
            }
            aria-activedescendant={
              slashBox.popup?.active ??
              (mention.activeRow
                ? mentionOptionId(mentionListId, mention.activeRow)
                : undefined)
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

const COMPOSER_TOASTS: ComposerToasts = {
  show: (line, track, retry) => errorToast({ line, track, retry }),
  dismiss: dismissToast,
  schedule: (line, { lasting }) =>
    errorToast({ line, track: "composer: schedule failed", lasting }),
};

/** No chapter names read yet: `@Frapp` is read on its own. */
const NO_NAMES: readonly string[] = [];
const NO_ROLES: readonly MentionRoleRow[] = [];
const NO_CHIPS: readonly PickedMentionSpan[] = [];

/** The scope of an edit's picks. */
const editScope = (messageId: string) => `edit:${messageId}`;
