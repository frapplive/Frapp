"use client";

import { useEffect, useRef, useState } from "react";
import type { OutboxAttachment } from "@repo/chat-core/adapters";
import { composerCardFailure } from "@repo/chat-core/composer-card";
import type { ComposerModel } from "@repo/chat-core/composer-model";
import {
  type ComposerCommands,
  type ComposerSendAsk,
  composerSendStep,
  type ComposerSendStep,
  composerWords,
} from "@repo/chat-core/composer-send";
import {
  type ComposerTarget,
  composerTargetKey,
} from "@repo/chat-core/composer-target";
import {
  composerSendFailure,
  type FailedSendNotice,
  failedSendNotice,
  type FailedSendToasts,
} from "@repo/chat-core/failed-send-notice";
import { slashBareStep, slashCommandOf } from "@repo/chat-core/slash-step";
import {
  askMentionQuestion,
  COMPOSER_WORDS,
  type DraftPicks,
  editMentionPicks,
  type MentionPick,
  type MentionRolePick,
  recordTokensAsLabels,
  type RecordMentionPick,
} from "@repo/validation";
import type { AskPostInComposer } from "./ask-channel-turns";
import {
  type ComposerSchedule,
  type ComposerSendLater,
  scheduleFromComposer,
} from "./composer-send-later";
import { forwardFailure } from "./forward-destinations";
import { useRecordMentionLabelFor } from "./record-mentions";
import { sendLaterRefusal } from "./scheduled-message-times";
import { useRefreshTaskMentionsAfterSend } from "./task-mentions";

/** An edit under way: what the message holds, for the field's picks to start from. */
export type ComposerEdit = {
  /** The message being changed. */
  of: string;
  /** Its words as the edit opened. */
  opened: string;
  links: readonly RecordMentionPick[];
  people: readonly MentionPick[];
  roles: readonly MentionRolePick[];
  /** Whether its picks were read with the chapter's names in. */
  rostered: boolean;
};

/** The app's error toasts, as the composer says them. The same object every draw. */
export type ComposerToasts = FailedSendToasts & {
  schedule: ComposerSchedule["report"];
};

/**
 * A composer's own state, for web's and the phone's `frapp/chat/composer.tsx`
 * (#8837): what the field holds, the line that says why a send was held, and
 * what is on its way. {@link useComposerSend} acts on it.
 *
 * While editing, the field holds the message being changed, each `+` link
 * shown as the label a pick writes (#6509, #6843), and the draft waits
 * underneath. An edit opened before the chapter's names are in reads its
 * picks again when they come (#8371).
 */
export function useComposerState({
  target,
  draft,
  onDraft,
  roster,
  origins,
  needs,
  heldFor,
  toasts,
}: {
  target: ComposerTarget | null;
  draft: string;
  onDraft: (text: string) => void;
  /** The chapter's people and roles, once they are in. */
  roster: Parameters<typeof editMentionPicks>[2];
  /** The app's own addresses, whose links are mentions too. */
  origins: readonly string[];
  needs: string | null;
  /**
   * What a held line is about: the line shows only while this is the same.
   * The phone gives what waits (`composerTargetKey`); web, whose line stays
   * until the words change or what waits is given up, gives nothing.
   */
  heldFor: string;
  toasts: ComposerToasts;
}) {
  const targetKey = composerTargetKey(target);
  const [heldLine, setHeldLine] = useState<{ of: string; line: string } | null>(
    null,
  );
  const hold = (line: string | null) =>
    setHeldLine(line === null ? null : { of: heldFor, line });
  // What a press on a grey Send said; drawn only while it is still why.
  const [said, setSaid] = useState<string | null>(null);
  // Said over the box once Send was pressed without it, until it is met.
  const [needsSaid, setNeedsSaid] = useState(false);
  if (!needs && needsSaid) setNeedsSaid(false);
  // A Send later on its way: Send and the plus wait for its answer, so
  // nothing it took can go twice.
  const [scheduleOut, setScheduleOut] = useState(false);
  const [sending, setSending] = useState<"forward" | "edit" | null>(null);

  const linkLabelFor = useRecordMentionLabelFor();
  const refreshTaskMentions = useRefreshTaskMentionsAfterSend(origins);

  // Filled as a new edit opens, set while rendering, as React's "adjusting
  // state when a prop changes" does.
  const editing = target?.kind === "edit" ? target : null;
  const [editHeld, setEdit] = useState<ComposerEdit | null>(null);
  const [editText, setEditText] = useState("");
  /** What this edit has saved so far, when more was typed while it saved. */
  const [editSaved, setEditSaved] = useState<string | null>(null);
  const rostered = roster.members.length > 0 || roster.roles.length > 0;
  if (!editing) {
    if (editHeld) setEdit(null);
  } else {
    // The people and roles it already reached stay picks (#8371).
    const reached = {
      mentioned: editing.mentioned,
      rolePicks: editing.rolePicks,
    };
    if (editHeld?.of !== editing.messageId) {
      const shown = recordTokensAsLabels(
        editing.text,
        linkLabelFor,
        undefined,
        origins,
      );
      setEditText(shown.text);
      setEditSaved(null);
      setEdit({
        of: editing.messageId,
        opened: shown.text,
        links: shown.picks,
        ...editMentionPicks(shown.text, reached, roster),
        rostered,
      });
    } else if (rostered && !editHeld.rostered) {
      setEdit({
        ...editHeld,
        ...editMentionPicks(editHeld.opened, reached, roster),
        rostered: true,
      });
    }
  }
  const edit = editing && editHeld?.of === editing.messageId ? editHeld : null;
  const text = editing ? (edit ? editText : "") : draft;

  // An edit, forward or card that didn't go says so once in an error toast
  // (#8544), with Try again where trying again can work. Try again presses
  // Send, and only while the same thing still waits.
  const sendNowRef = useRef<() => void>(() => undefined);
  const failedSend = useRef<FailedSendNotice | null>(null);
  useEffect(() => {
    const notice = failedSendNotice(toasts, () => sendNowRef.current());
    // Kept after it closes: an answer may still come, to be said without
    // Try again.
    failedSend.current = notice;
    return () => notice.close();
  }, [toasts]);
  // What waits now, for an answer to read: another message can be picked
  // while one is on its way.
  const waitingKey = useRef(targetKey);
  useEffect(() => {
    waitingKey.current = targetKey;
    failedSend.current?.waiting(targetKey);
  }, [targetKey]);
  // The draft and the edit as they are now, for a late answer to read: the
  // member may have written again while it was out.
  const draftNow = useRef(draft);
  const editNow = useRef(editText);
  useEffect(() => {
    draftNow.current = draft;
    editNow.current = editText;
  }, [draft, editText]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  return {
    target,
    targetKey,
    edit,
    /** What the message holds, so a Save that changes nothing just closes. */
    editOpened: edit ? (editSaved ?? edit.opened) : null,
    text,
    held: heldLine?.of === heldFor ? heldLine.line : null,
    said,
    needsSaid,
    scheduleOut,
    sending,
    /** Says why a send was held, until the words change; `null` clears it. */
    hold,
    say: setSaid,
    sayNeeds: () => setNeedsSaid(true),
    /** The field changed: what was said about the old words goes. */
    write: (next: string) => {
      hold(null);
      setSaid(null);
      if (editing) setEditText(next);
      else onDraft(next);
    },
    /**
     * An edit saved as `words`. Whether that was all of it: with more typed
     * while it saved, the edit stays open for another Save (#8849).
     */
    editWent: (words: string) => {
      if (editNow.current.trim() === words) return true;
      setEditSaved(words);
      return false;
    },
    /** Empties the draft as what it held goes, for {@link isEmptyNow} to read at once. */
    emptyDraft: () => {
      onDraft("");
      draftNow.current = "";
    },
    /** Whether nothing was written since, however late the answer. */
    isEmptyNow: () => draftNow.current === "",
    isShown: () => mounted.current,
    setSending,
    setScheduleOut,
    onDraft,
    refreshTaskMentions,
    toasts,
    refs: { sendNowRef, failedSend, waitingKey },
  };
}

/** The picks a field holds (each app's `useMentionList`). */
export type ComposerPicks = {
  /** Words as they go out: each `+` label picked as its record's token. */
  bodyFor: (words: string) => string;
  picksFor: (words: string) => MentionPick[];
  rolePicksFor: (words: string) => MentionRolePick[];
  heldPicks: () => DraftPicks;
  restorePicks: (picks: DraftPicks) => void;
  clearPicks: () => void;
};

/** The photos and files waiting in the box, which each app keeps its own way. */
export type ComposerFiles<Taken> = {
  count: number;
  uploading: boolean;
  failedUpload?: boolean;
  ready: OutboxAttachment[];
  /** Takes them out of the box as a schedule goes, to put back if it fails. */
  take: () => Taken;
  putBack: (taken: Taken) => void;
  /** Lets go of what was taken and won't be put back. */
  drop?: (taken: Taken) => void;
  waitingNow: () => number;
};

/**
 * What became of a message that left the box at once. One that couldn't be
 * queued says what goes back into the box with it, such as the reply it
 * carried (#9020), and what to let go of where the box has moved on.
 */
export type ComposerSent =
  | { queued: true }
  | { queued: false; giveBack: () => void; letGo?: () => void };

/** A message on its way, for the app to send. */
export type ComposerMessage = {
  body: string;
  mentionPicks: MentionPick[];
  rolePicks: MentionRolePick[];
  /** The words as typed. */
  words: string;
};

/**
 * What a composer's Send, Try again and Send later do, on web and the phone
 * (#8837). What a press does is read once ({@link composerSendStep}); here it
 * is done, and what each answer leaves in the box. An edit, a forward or a
 * card that fails stays, with why.
 */
export function useComposerSend<Taken>(
  state: ReturnType<typeof useComposerState>,
  {
    model,
    picks,
    files,
    names,
    ask,
    onAsk,
    askPost,
    commands,
    holdsLongEdit,
    onHeldPress,
    onGo,
    onStep,
    onSend,
    onSaveEdit,
    onSendCard,
    onForward,
    onCancelTarget,
    sendLater,
  }: {
    model: ComposerModel;
    picks: ComposerPicks;
    files: ComposerFiles<Taken>;
    names: readonly string[];
    ask: ComposerSendAsk | null;
    onAsk?: (question: string) => void;
    askPost: AskPostInComposer | null;
    commands?: ComposerCommands;
    holdsLongEdit?: boolean;
    /**
     * Set while dictation listens or tidies: a press stops it, and Send is
     * pressed again once the words land.
     */
    onHeldPress?: (() => void) | null;
    /** The box's words are on their way, or about to be read for it. */
    onGo?: () => void;
    /** A `/` command's step, where the box reads commands. */
    onStep?: (
      step: Extract<ComposerSendStep, { kind: "form" | "run" }>,
    ) => void;
    /**
     * `false` says it wasn't taken, and the box keeps everything. A promise
     * has the box emptied here, and what it held put back if the message
     * couldn't be queued; with neither, the app empties it.
     */
    onSend: (message: ComposerMessage) => void | false | Promise<ComposerSent>;
    onSaveEdit?: (
      messageId: string,
      text: string,
      mentionPicks: MentionPick[],
      rolePicks: MentionRolePick[],
    ) => Promise<void>;
    onSendCard?: (note: string, mentionPicks: MentionPick[]) => Promise<void>;
    onForward?: (
      messageId: string,
      note: string,
      mentionPicks: MentionPick[],
    ) => Promise<void>;
    onCancelTarget: () => void;
    sendLater: ComposerSendLater | null;
  },
) {
  const { target, targetKey, text, hold, say, onDraft, refreshTaskMentions } =
    state;
  const { sendNowRef, failedSend, waitingKey } = state.refs;

  /**
   * Empties the box as what it held goes, keeping all of it to put back if
   * it fails: the words, their picks (#6844) and the files. It goes back
   * only into a box still on screen that nobody has written in or added to.
   */
  const takeOut = () => {
    const held = picks.heldPicks();
    const taken = files.take();
    state.emptyDraft();
    picks.clearPicks();
    return {
      untouched: () => state.isEmptyNow() && files.waitingNow() === 0,
      putBack: () => {
        files.putBack(taken);
        onDraft(text);
        picks.restorePicks(held);
      },
      drop: () => files.drop?.(taken),
    };
  };
  // The newest message sent: an earlier one that fails after it stays gone,
  // or sending it again would land it after the one that followed it.
  const newestSend = useRef(0);

  /** One thing on its way that can fail and stay in the box. */
  const go = (
    sending: "forward" | "edit",
    request: Promise<void>,
    done: (stillWaits: boolean) => void,
    failed: (error: unknown) => {
      line: string;
      retry: boolean;
      track: string;
    },
  ) => {
    const of = targetKey;
    hold(null);
    state.setSending(sending);
    void request
      .then(() => done(waitingKey.current === of))
      .catch((error: unknown) =>
        failedSend.current?.fail({ of, ...failed(error) }),
      )
      .finally(() => state.setSending(null));
  };
  /** A note went with what waited, so the box is empty again. */
  const noteWent = (body: string) => {
    refreshTaskMentions(body);
    onDraft("");
    picks.clearPicks();
  };

  const send = () => {
    if (onHeldPress) {
      if (model.send.press === "send") onHeldPress();
      return;
    }
    // A press with nothing written says why nothing happened (#6678).
    switch (model.send.press) {
      case "wait":
        return;
      case "needs":
        state.sayNeeds();
        return;
      case "say":
        say(model.send.why);
        return;
      case "send":
        break;
    }
    failedSend.current?.clear();
    onGo?.();
    if (target?.kind === "ask" && !askPost) return;
    const step = composerSendStep({
      text,
      target,
      editOpened: state.editOpened,
      bodyFor: picks.bodyFor,
      files: files.count,
      names,
      ask,
      commands,
      holdsLongEdit,
    });
    switch (step.kind) {
      case "nothing":
        return;
      case "hold":
        hold(step.line);
        return;
      case "close":
        picks.clearPicks();
        onCancelTarget();
        return;
      case "save":
        if (!onSaveEdit) return;
        go(
          "edit",
          onSaveEdit(
            step.messageId,
            step.body,
            picks.picksFor(step.words),
            picks.rolePicksFor(step.words),
          ),
          (stillWaits) => {
            refreshTaskMentions(step.body);
            // Only this edit closes, never a reply or another edit started
            // while its save was on its way, nor words typed meanwhile.
            if (!stillWaits || !state.editWent(step.words)) return;
            picks.clearPicks();
            onCancelTarget();
          },
          (error) => ({
            ...composerSendFailure(COMPOSER_WORDS.editFailed, error),
            track: "composer: edit failed",
          }),
        );
        return;
      case "post":
        // The field keeps the words until the answer has posted.
        hold(null);
        askPost?.post(step.body, picks.picksFor(step.words));
        return;
      case "ask":
        hold(null);
        say(null);
        // A reply staged was context for a message that isn't being sent.
        if (target?.kind === "reply") onCancelTarget();
        onAsk?.(step.question);
        onDraft("");
        picks.clearPicks();
        return;
      case "form":
      case "run":
        onStep?.(step);
        return;
      case "card":
        if (!onSendCard) return;
        say(null);
        go(
          "forward",
          onSendCard(step.body, picks.picksFor(step.words)),
          // The card and its note went together; the host lets the card go.
          () => noteWent(step.body),
          // Both stay, with why, and nothing was made (#8187).
          (error) => ({
            ...composerCardFailure(error),
            track: "composer: card failed",
          }),
        );
        return;
      case "forward":
        if (!onForward) return;
        go(
          "forward",
          onForward(step.messageId, step.body, picks.picksFor(step.words)),
          (stillWaits) => {
            noteWent(step.body);
            // The quote goes only if it still holds the message sent, never
            // one picked while this was on its way.
            if (stillWaits) onCancelTarget();
          },
          (error) => ({
            ...forwardFailure(error),
            track: "composer: forward failed",
          }),
        );
        return;
      case "send": {
        const taken = onSend({
          body: step.body,
          mentionPicks: picks.picksFor(step.words),
          rolePicks: picks.rolePicksFor(step.words),
          words: step.words,
        });
        if (taken === false) return;
        hold(null);
        say(null);
        refreshTaskMentions(step.body);
        const mine = ++newestSend.current;
        if (!taken) {
          picks.clearPicks();
          return;
        }
        const box = takeOut();
        void taken.then((sent) => {
          if (sent.queued) {
            box.drop();
            return;
          }
          if (
            newestSend.current !== mine ||
            !state.isShown() ||
            !box.untouched()
          ) {
            box.drop();
            sent.letGo?.();
            return;
          }
          box.putBack();
          sent.giveBack();
        });
      }
    }
  };
  useEffect(() => {
    sendNowRef.current = send;
  });

  const scheduling = useRef(false);
  const scheduleAt = (at: Date): Promise<void> => {
    if (!sendLater) return Promise.resolve();
    const of = targetKey;
    // Held or left out as Send holds or leaves it out (#8850).
    const bare = slashBareStep(text);
    const typed = commands && bare?.kind === "drop" ? "" : text.trim();
    const words = composerWords(typed);
    const body = picks.bodyFor(words);
    let box: ReturnType<typeof takeOut> | null = null;
    return scheduleFromComposer({
      sendLater,
      inFlight: scheduling,
      hold: state.setScheduleOut,
      refusal:
        (bare?.kind === "held" ? bare.line : null) ??
        sendLaterRefusal({
          text: typed,
          files: files.count,
          uploading: files.uploading,
          failedUpload: files.failedUpload,
          command: Boolean(commands) && slashCommandOf(text) !== null,
          // A question for Frapp is never posted (#4713); while it isn't
          // known whether this member has Ask, it is held the same way.
          asksFrapp:
            ask !== null &&
            ask.access !== "no" &&
            askMentionQuestion(text.trim(), names) !== null,
          offline: sendLater.offline,
        }),
      send: {
        text: body,
        attachments: files.ready,
        mentionPicks: picks.picksFor(words),
        rolePicks: picks.rolePicksFor(words),
        replyToId: target?.kind === "reply" ? target.messageId : null,
      },
      at,
      words: text.trim(),
      // All of it leaves the box on the press, files too: they outlive this
      // screen, and Send's hold here doesn't, so left in the box they could
      // go twice after a look elsewhere.
      clear: () => {
        hold(null);
        say(null);
        onGo?.();
        box = takeOut();
      },
      untouched: () => box?.untouched() ?? false,
      restore: () => box?.putBack(),
      discard: () => box?.drop(),
      shown: state.isShown,
      report: state.toasts.schedule,
      scheduled: () => {
        box?.drop();
        refreshTaskMentions(body);
      },
      replyStaged: () => waitingKey.current === of,
      cancelReply: onCancelTarget,
    });
  };

  return {
    send,
    /**
     * Whether Send later is offered: for a new message or a reply once there
     * is something to send, never an edit, a forward, a card or an answer.
     */
    laterShown:
      sendLater !== null &&
      !onHeldPress &&
      model.send.state === "ready" &&
      (target === null || target.kind === "reply") &&
      // What is scheduled is kept whole, so its files are up first.
      !files.uploading &&
      !files.failedUpload,
    scheduleAt,
  };
}
