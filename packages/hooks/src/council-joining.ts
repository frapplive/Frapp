"use client";

import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { codeOf } from "@repo/api-sdk";
import { formatDay } from "@repo/formatting";
import {
  AFFILIATION_SCHOOL_UNVERIFIED_CODE,
  CHANNELS_HOME_WORDS,
  COUNCIL_ASK_WORDS,
  COUNCIL_INVITE_WORDS,
  COUNCIL_REQUEST_WORDS,
  SCHOOL_CODE_LENGTH,
  SCHOOL_CODE_RESEND_SECONDS,
  SCHOOL_STEP_COPY,
  councilAskerLine,
  isPlainSchoolEmail,
} from "@repo/validation";
import { useEmailCodeForm, type EmailCodeForm } from "./email-code-form";
import {
  useNeedsYouWrite,
  type NeedsYouRead,
  type WaitingInvite,
  type WaitingRequest,
} from "./needs-you";
import { useShellLook } from "./shell-look";
import {
  affiliationErrorCopy,
  chapterAffiliationsKey,
  councilChaptersKey,
  decideChapterCouncil,
  decideCouncilChapter,
  useRequestCouncil,
  type ChapterCouncilRow,
  type CouncilChapterRow,
  type CouncilLink,
} from "./use-council-chapters";
import { refreshCouncilOfficers } from "./use-council-officers";
import type { Notice, Tell } from "./use-failure-line";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import {
  useConfirmSchoolVerification,
  useMySchools,
  useStartSchoolVerification,
} from "./use-schools";

/**
 * A chapter joining a council, on both apps and from either side (#8916;
 * `spec/architecture/school-layer.md` § 2.4): asking, and answering an
 * invite or a request, wherever it is opened. The reads and writes are
 * `use-council-chapters.ts`, the words `@repo/validation`'s
 * `council-chapters.ts`, and the server's half its affiliation services.
 */

/**
 * The rows whose write is on its way. `hold` takes one until the release it
 * returns is called, or returns null while it is already held; letting go of
 * one never frees another's.
 */
function useHeldKeys() {
  const [held, setHeld] = useState<ReadonlySet<string>>(() => new Set());
  // Read synchronously, so a double press is refused before React has drawn
  // the first one's busy look.
  const running = useRef(new Set<string>());
  const hold = useCallback((key: string): (() => void) | null => {
    if (running.current.has(key)) return null;
    running.current.add(key);
    setHeld(new Set(running.current));
    return () => {
      running.current.delete(key);
      setHeld(new Set(running.current));
    };
  }, []);
  return { isBusy: (key: string) => held.has(key), hold };
}

/**
 * One affiliation step at a time per row: `isBusy(key)` says whether that
 * row's step is still running, a second press on it does nothing until it
 * settles, and a step settling clears only its own row, never another's
 * still on its way. A failed step is said through `say` in the API's own
 * sentence where it has one (`affiliationErrorCopy`), else `fallback`. The
 * council's Chapters and a chapter's School and council both run their
 * steps through this.
 */
export function useAffiliationStepRunner(say: Tell) {
  const { isBusy, hold } = useHeldKeys();
  async function run(
    key: string,
    step: () => Promise<unknown>,
    fallback: string,
  ) {
    const release = hold(key);
    if (!release) return;
    try {
      await step();
    } catch (error) {
      say(affiliationErrorCopy(error, fallback), "failed");
    } finally {
      release();
    }
  }
  return { isBusy, run };
}

/** An invite or a request, waiting on this space's answer. */
export type CouncilWaiting = WaitingInvite | WaitingRequest;
export type CouncilAnswer = "accepted" | "declined";

/** The question an invite or a request opens, in both apps' words. */
export interface CouncilQuestion {
  kind: CouncilWaiting["kind"];
  /** Whose mark it shows: the other side's. */
  name: string;
  title: string;
  /** "Invited December 23 by Jordan Reyes". */
  line: string;
  /** What joining lets the council see, when it sees anything. */
  sees?: string;
  /** Who is asking, on a request: their name, then their title and email. */
  asker: { name: string; detail: string } | null;
  accept: string;
  decline: string;
  later: string;
}

export function councilQuestion(
  waiting: CouncilWaiting,
  now: Date = new Date(),
): CouncilQuestion {
  const day = formatDay(waiting.askedAt, now) ?? "";
  const by = waiting.askedBy;
  if (waiting.kind === "council") {
    const WORDS = COUNCIL_INVITE_WORDS;
    return {
      kind: waiting.kind,
      name: waiting.councilName,
      title: WORDS.title(waiting.councilName),
      line: WORDS.invited(day, by?.name ?? null),
      sees: WORDS.sees(waiting.recruits),
      asker: null,
      accept: WORDS.join,
      decline: WORDS.decline,
      later: WORDS.later,
    };
  }
  const WORDS = COUNCIL_REQUEST_WORDS;
  return {
    kind: waiting.kind,
    name: waiting.chapterName,
    title: WORDS.title(waiting.chapterName),
    line: WORDS.asked(day),
    asker: by
      ? {
          name: by.name,
          detail: [by.title, by.school_email].filter(Boolean).join(" · "),
        }
      : null,
    accept: WORDS.accept,
    decline: WORDS.decline,
    later: WORDS.later,
  };
}

/**
 * A row waiting in the council's Chapters: who asked, for a request, and the
 * day it was asked or invited.
 */
export function councilChapterWaiting(
  { link }: Pick<CouncilChapterRow, "link">,
  now: Date = new Date(),
): { who: string | null; day: string | null } {
  const day = formatDay(link.created_at, now);
  if (link.proposed_by_side === "council") {
    return { who: null, day: day && COUNCIL_INVITE_WORDS.invited(day, null) };
  }
  const by = link.asked_by;
  return {
    who: by
      ? [councilAskerLine(by), by.school_email].filter(Boolean).join(" · ")
      : null,
    day: day && COUNCIL_REQUEST_WORDS.asked(day),
  };
}

const withoutLink = (read: NeedsYouRead, linkId: string): NeedsYouRead => ({
  ...read,
  council_invites: (read.council_invites ?? []).filter(
    (invite) => invite.link_id !== linkId,
  ),
  council_requests: (read.council_requests ?? []).filter(
    (request) => request.link_id !== linkId,
  ),
});

/**
 * Answering an invite or a request: `open` asks, the answer goes for the
 * whole space, and closing the question leaves it waiting. Its row in Needs
 * you leaves at once and comes back if the answer didn't save. `notify` is
 * the app's `tellNoticeAs`.
 */
export function useCouncilAnswer(notify: (notice: Notice) => void): {
  /** What is being asked; null while nothing is. */
  asking: CouncilQuestion | null;
  open: (waiting: CouncilWaiting) => void;
  close: () => void;
  answer: (answer: CouncilAnswer) => void;
  /** Whether this link's answer is on its way. */
  isAnswering: (linkId: string) => boolean;
} {
  const own = useShellLook().chapter?.name ?? "";
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const spaceId = useActiveChapterId();
  const [waiting, setWaiting] = useState<CouncilWaiting | null>(null);
  const { isBusy, hold } = useHeldKeys();
  const write = useNeedsYouWrite<{
    waiting: CouncilWaiting;
    status: CouncilAnswer;
  }>(
    "council-answer",
    async ({ waiting: { kind, linkId }, status }) => {
      const invite = kind === "council";
      // Needs you is `useNeedsYouWrite`'s to refresh, once no other write is
      // out; the page that lists the links is refreshed here.
      try {
        await (invite ? decideChapterCouncil : decideCouncilChapter)(client, {
          linkId,
          status,
        });
      } finally {
        refreshCouncilOfficers(
          queryClient,
          invite ? "chapter" : "council",
          spaceId,
        );
        await queryClient.invalidateQueries({
          queryKey: invite
            ? chapterAffiliationsKey(spaceId)
            : councilChaptersKey(spaceId),
        });
      }
    },
    (read, { waiting: { linkId } }) => withoutLink(read, linkId),
  );
  const { mutateAsync } = write;

  const answer = useCallback(
    (status: CouncilAnswer) => {
      if (!waiting) return;
      setWaiting(null);
      const release = hold(waiting.linkId);
      if (!release) return;
      const said =
        status === "declined"
          ? waiting.kind === "council"
            ? COUNCIL_INVITE_WORDS.declined
            : COUNCIL_REQUEST_WORDS.declined
          : waiting.kind === "council"
            ? COUNCIL_INVITE_WORDS.joined(own, waiting.councilName)
            : COUNCIL_REQUEST_WORDS.joined(waiting.chapterName, own);
      void mutateAsync({ waiting, status })
        .then(
          () => notify({ line: said }),
          (error: unknown) =>
            notify({
              line: affiliationErrorCopy(error, CHANNELS_HOME_WORDS.failed),
              failed: true,
            }),
        )
        .finally(release);
    },
    [waiting, hold, mutateAsync, notify, own],
  );

  return {
    asking: waiting ? councilQuestion(waiting) : null,
    open: setWaiting,
    close: useCallback(() => setWaiting(null), []),
    answer,
    isAnswering: isBusy,
  };
}

/** Asking to join a council: what the council will see, and the way to it. */
export interface CouncilAsking {
  title: string;
  line: string;
  /** The officer's school email is still to be confirmed, in `form`. */
  needsEmail: boolean;
}

/**
 * Asking to join a council takes the asking officer's own email at its
 * school (Paul, 2026-12-23), so the first ask proves one and the ask goes on
 * its own once the code is right. The server decides: a list of the
 * officer's schools that is still loading, or out of date, only picks which
 * step opens first.
 */
export function useCouncilAsk({
  enabled,
  run,
  tell,
}: {
  /** Whether the viewer can ask at all. */
  enabled: boolean;
  /** Sends it with its council's row held (`useAffiliationStepRunner`). */
  run: (key: string, step: () => Promise<unknown>) => Promise<void>;
  tell: Tell;
}): {
  asking: CouncilAsking | null;
  open: (row: ChapterCouncilRow) => void;
  close: () => void;
  /** Sends the request, for an officer whose email is confirmed. */
  ask: () => void;
  form: EmailCodeForm;
} {
  const own = useShellLook().chapter?.name ?? "";
  const [council, setCouncil] = useState<ChapterCouncilRow["council"] | null>(
    null,
  );
  // The council being asked now, for a code still being checked when the ask
  // is closed: the email is confirmed, and nothing is sent.
  const askingId = useRef<string | null>(null);
  const show = (next: ChapterCouncilRow["council"] | null) => {
    askingId.current = next?.id ?? null;
    setCouncil(next);
  };
  /** The server said this officer's email isn't confirmed, whatever the list. */
  const [refused, setRefused] = useState(false);
  const schools = useMySchools({ enabled }).data;
  const request = useRequestCouncil();
  const start = useStartSchoolVerification();
  const confirm = useConfirmSchoolVerification();
  const schoolId = council?.school_id ?? "";

  const send = (to: ChapterCouncilRow["council"]) => {
    show(null);
    void run(to.id, async () => {
      let link: CouncilLink;
      try {
        link = await request.mutateAsync(to.id);
      } catch (error) {
        if (codeOf(error) !== AFFILIATION_SCHOOL_UNVERIFIED_CODE) throw error;
        setRefused(true);
        show(to);
        return;
      }
      // A council that had already invited the chapter: asking accepts it.
      tell(
        link.status === "accepted"
          ? COUNCIL_INVITE_WORDS.joined(own, to.name)
          : COUNCIL_ASK_WORDS.asked,
      );
    });
  };

  const form = useEmailCodeForm({
    words: {
      send: SCHOOL_STEP_COPY.sendCode,
      confirm: COUNCIL_ASK_WORDS.ask,
      notAnEmail: SCHOOL_STEP_COPY.notAnEmail,
      sendFailed: SCHOOL_STEP_COPY.sendFailed,
      confirmFailed: SCHOOL_STEP_COPY.verifyFailed,
    },
    codeLength: SCHOOL_CODE_LENGTH,
    refusals: "school.",
    isEmail: isPlainSchoolEmail,
    send: {
      mutateAsync: async (email) => {
        const sent = await start.mutateAsync({ schoolId, email });
        return {
          email: sent.email,
          resend_after_seconds:
            sent.resend_after_seconds ?? SCHOOL_CODE_RESEND_SECONDS,
        };
      },
      isPending: start.isPending,
    },
    confirm: {
      mutateAsync: (code) => confirm.mutateAsync({ schoolId, code }),
      isPending: confirm.isPending,
    },
    onConfirmed: () => {
      if (council && askingId.current === council.id) send(council);
    },
    sayFailed: (line) => tell(line, "failed"),
  });

  const confirmed =
    !refused &&
    (schools === undefined ||
      schools.some((mine) => mine.school.id === council?.school_id));

  return {
    asking: council
      ? {
          title: COUNCIL_ASK_WORDS.title(council.name),
          line: COUNCIL_ASK_WORDS.sees(council.recruits),
          needsEmail: !confirmed,
        }
      : null,
    open: (row) => {
      setRefused(false);
      form.reset();
      show(row.council);
    },
    close: () => show(null),
    ask: () => {
      if (council) send(council);
    },
    form,
  };
}
