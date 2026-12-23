import type { OutboxAttachment } from "@repo/chat-core/adapters";
import type { MentionPick, MentionRolePick } from "@repo/validation";
import { errorCopy } from "./error-copy";
import { SCHEDULE_COPY } from "./scheduled-message-times";

/**
 * What a new-look composer's Send later schedules (R15Messages, #4956): the
 * box's words, files and picks, the message a staged reply answers, and
 * when. The same on web and the phone.
 */
export type ScheduledSend = {
  text: string;
  attachments: OutboxAttachment[];
  mentionPicks: MentionPick[];
  rolePicks: MentionRolePick[];
  /** The message a staged reply answers. */
  replyToId: string | null;
  at: Date;
};

/**
 * Send later, where the member may schedule here (`useComposerSendLater`): whether the app is
 * offline (scheduling has no outbox), and the schedule itself, which
 * rejects with why it didn't go.
 */
export type ComposerSendLater = {
  offline: boolean;
  schedule: (send: ScheduledSend) => Promise<void>;
};

/**
 * Rejects a Send later that didn't go, once its toast has said why, so a
 * custom time's dialog or bubble stays open.
 */
export class SendLaterRefused extends Error {
  constructor(line: string) {
    super(line);
    this.name = "SendLaterRefused";
  }
}

/**
 * One Send later from a new-look composer, everything about it that isn't
 * the platform's: what each app does to its own box, files and screen comes
 * in as steps.
 */
export type ComposerSchedule = {
  sendLater: ComposerSendLater;
  /** Set while a schedule is out, across presses (a ref the composer keeps). */
  inFlight: { current: boolean };
  /** Holds Send (and the plus) while the schedule is out, so nothing goes twice. */
  hold: (on: boolean) => void;
  /** Why what the box holds can't be scheduled (`sendLaterRefusal`), or `null`. */
  refusal: string | null;
  /** What goes, read before the box clears. */
  send: Omit<ScheduledSend, "at">;
  at: Date;
  /** The words as typed, for a failure said after the composer has gone. */
  words: string;
  /** Empties the box as the request goes: its words, picks and the files that go. */
  clear: () => void;
  /** Whether nothing was written in the box since it was cleared. */
  untouched: () => boolean;
  /** Puts back what `clear` took: the words, their picks and the files. */
  restore: () => void;
  /** Lets go of what `clear` took and won't be put back (a file's preview). */
  discard?: () => void;
  /** Whether the composer is still on screen, its box there to put back into. */
  shown: () => boolean;
  /**
   * Says why it didn't go, in an error toast: a `lasting` one when it holds
   * the message's only copy, so moving between screens never drops it.
   */
  report: (line: string, how: { lasting: boolean }) => void;
  /** Once it is scheduled: the files that went leave, mentions refresh. */
  scheduled: () => void;
  /** Whether the reply that went is still the one staged. */
  replyStaged: () => boolean;
  /** Takes the reply back out of the box. */
  cancelReply: () => void;
};

/**
 * Schedules what a new-look composer holds (`scheduleAt` on both apps): a
 * second schedule while one is out is refused, not dropped, and so is what
 * can't be scheduled, keeping everything. Otherwise the box clears as the
 * request goes, as a send's does, so words typed meanwhile aren't wiped by
 * it, and Send holds until it answers. A failure puts the words, their
 * picks and the files back into a box nobody wrote in since, and says why
 * in an error toast; written in, the message is gone and the toast says so.
 * After the composer has gone (the member left the conversation or the
 * thread) the toast carries the words, since nothing is there to put them
 * back into. Once scheduled the files leave and the reply strip goes,
 * unless another reply was staged meanwhile.
 *
 * Rejects with {@link SendLaterRefused}, carrying the line said, whenever
 * it didn't go.
 */
export async function scheduleFromComposer(
  run: ComposerSchedule,
): Promise<void> {
  if (run.inFlight.current) {
    run.report(SCHEDULE_COPY.busy, { lasting: false });
    throw new SendLaterRefused(SCHEDULE_COPY.busy);
  }
  if (run.refusal) {
    run.report(run.refusal, { lasting: false });
    throw new SendLaterRefused(run.refusal);
  }
  run.inFlight.current = true;
  run.hold(true);
  run.clear();
  try {
    await run.sendLater.schedule({ ...run.send, at: run.at });
  } catch (error) {
    const detail = errorCopy(error);
    if (!run.shown()) {
      run.discard?.();
      const line = SCHEDULE_COPY.notScheduled(detail, run.words);
      run.report(line, { lasting: true });
      throw new SendLaterRefused(line);
    }
    const untouched = run.untouched();
    if (untouched) run.restore();
    else run.discard?.();
    const line = `${SCHEDULE_COPY.failed}. ${
      untouched ? detail : SCHEDULE_COPY.notPutBack(detail, "composer")
    }`;
    run.report(line, { lasting: false });
    throw new SendLaterRefused(line);
  } finally {
    run.inFlight.current = false;
    run.hold(false);
  }
  run.scheduled();
  if (run.send.replyToId && run.replyStaged()) run.cancelReply();
}
