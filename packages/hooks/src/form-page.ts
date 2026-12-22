"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { isCardClosed } from "@repo/chat-core/card-closing";
import {
  cardExportFilenamePrefix,
  fetchFormResponses,
  formResponsesExportRows,
  formResponsesKey,
  summarizeFormResponses,
  type MemberLabel,
} from "@repo/chat-core/form-responses";
import {
  FORM_PAGE_WORDS,
  formAnswerProblems,
  formAnswersForSave,
  formAnswersWithEdits,
  formDeadlineLine,
  formOpenRead,
  formOpenReadNote,
  formPageLive,
  formPageNotice,
  formProblemCountLine,
  formResponseKey,
  formSendLabel,
  formSentLine,
  readFormPayload,
  saveFormResponse,
  type FormAnswerEdits,
  type FormAnswers,
  type FormPayload,
} from "@repo/chat-core/forms";
import { refreshNeedsYou } from "@repo/chat-core/chat-client";
import type { ChatMessage } from "@repo/chat-core/types";
import { MORE_CARD_WORDS } from "@repo/validation";
import { actorLabel } from "./display-names";
import { readKeptDraft, useKeptDraftKeys, writeKeptDraft } from "./kept-drafts";
import { useOwnFormResponse } from "./own-form-response";
import { actionFailure, type ActionFailure } from "./use-failure-line";
import { useFrappClient } from "./use-frapp-client";
import { useMemberDisplayNames } from "./use-members";
import { useNow } from "./use-now";
import { useQueryOnline } from "./use-query-online";

/**
 * A form's two surfaces in the new look (#7590): the form to answer and its
 * creator's Responses, held once here for web's pane and the phone's pushed
 * screen, so the two read, check, save and word a form the same way. The
 * rules are today's (`apps/web/components/chat/form-fill-dialog.tsx`,
 * `apps/mobile/components/chat/form-fill-page.tsx`), whose pieces are
 * `@repo/chat-core/forms`.
 */

/**
 * The open form's row, kept while it can still be answered. A row that is
 * deleted, or no longer reads as a form, is `gone`, and the surface leaves.
 *
 * `live` is the conversation's copy, when it has one; `pressed` is the copy
 * the card handed over when it was pressed (a thread's reply, or a row
 * outside the loaded window). The live copy wins; once one has been seen,
 * a row that only left the loaded window (a reconnect backfill that came
 * back full trims every older row) keeps the last live copy, so a form seen
 * closed stays closed rather than falling back to the pressed copy, which
 * was open. The pressed copy is used only before any live copy is seen.
 */
export function useFormPageRow(
  live: ChatMessage | null | undefined,
  pressed: ChatMessage | null | undefined,
): {
  message: ChatMessage | null;
  payload: FormPayload | null;
  gone: boolean;
} {
  const [lastSeen, setLastSeen] = useState<ChatMessage | null>(null);
  const row = live ?? lastSeen ?? pressed ?? null;
  const message = row && formPageLive(row) ? row : null;
  // Kept during render, as today's host keeps it, so no frame draws a copy
  // older than the one just seen. Only a live copy is remembered.
  if (live && message === live && live !== lastSeen) setLastSeen(live);
  const payload = useMemo(
    () => (message ? readFormPayload(message) : null),
    [message],
  );
  return {
    message: payload ? message : null,
    payload,
    gone: !message || !payload,
  };
}

/**
 * The form to answer: every question, the viewer's own answers, and Send.
 *
 * - Read again on open, whatever the card's copy's age (#4727): answers sent
 *   from the other device since must not be overwritten by a stale prefill.
 *   Until that read lands the questions are held; if it waits for the
 *   network or fails, they become editable on the copy there is and `note`
 *   says why (`formOpenRead`, #4752).
 * - A closed form shows the answers that were sent, read-only.
 * - Send checks the required questions first (`formAnswerProblems`), and
 *   once pressed with some unanswered, `problemLine` and each question's
 *   problem show.
 * - Edits not yet sent are kept as a draft per form (`formAnswersDraftForm`)
 *   in the kept-drafts store, for the signed-in member in this chapter, as
 *   the plus's create forms keep theirs: anything that takes web's side
 *   pane, or the phone's swipe back and Android's back, leaves them there,
 *   and opening the form again shows them over the saved answers. They go
 *   when the answers are sent, when the member discards them (`discard`),
 *   and with every kept draft at sign-out (`dropAllKeptDrafts`). A closed
 *   form still shows only what was sent.
 * - The save outlives the surface: one still in flight when the member
 *   closes and reopens this form holds the new surface's questions until it
 *   lands and the answers are read again, so the reopened one can't edit,
 *   and send back, the answers from before it. A save that lands after the
 *   surface closed reads the answers again rather than writing them into the
 *   cache, whose key holds no user id.
 */
export function useFormFill(
  messageId: string,
  payload: FormPayload,
  {
    onSent,
    onDone,
  }: {
    /** Answers sent, or Answers updated: the app's toast. */
    onSent: (line: string) => void;
    /** The surface closes. */
    onDone: () => void;
  },
) {
  const apiClient = useFrappClient();
  const queryClient = useQueryClient();
  const now = useNow();
  const closed = isCardClosed(payload, now);
  const deadline = formDeadlineLine(payload, now);

  const response = useOwnFormResponse(messageId, true, true);
  // Once the surface stops waiting for the read, it doesn't start again: a
  // read resumed after a pause, or tried again, mustn't lock the questions
  // mid-edit (`formOpenRead`).
  const [gaveUp, setGaveUp] = useState(false);
  const online = useQueryOnline();
  const read = formOpenRead(response, { online, gaveUp });
  if (!gaveUp && (read === "offline" || read === "unchecked")) setGaveUp(true);
  const synced = read !== "reading";
  const saved = response.data?.answers;
  // Loaded at least once (`null` is "not answered yet"). A failed background
  // refetch keeps the answers on screen rather than swapping the questions
  // for an error mid-edit.
  const loaded = response.data !== undefined;
  const answered = !!response.data;
  const note = formOpenReadNote(read, {
    loaded,
    closed,
    pending: response.isPending,
  });

  // The member's edits, per question, over the answers they last sent:
  // kept outside the surface, so leaving it doesn't lose them.
  const draftKey = useKeptDraftKeys().draft(formAnswersDraftForm(messageId));
  const [edits, setEdits] = useState<FormAnswerEdits>(
    () => readKeptDraft<FormAnswerEdits>(draftKey) ?? {},
  );
  const editsRef = useRef(edits);
  const [showProblems, setShowProblems] = useState(false);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [sending, setSending] = useState(false);
  // A closed form shows what was sent, never edits that didn't go out.
  const current = useMemo(
    () => (closed ? (saved ?? {}) : formAnswersWithEdits(saved, edits)),
    [closed, edits, saved],
  );
  const problems = useMemo(
    () => formAnswerProblems(payload.questions, current),
    [payload.questions, current],
  );
  const problemCount = Object.keys(problems).length;

  const setAnswer = useCallback(
    (questionId: string, value: string | string[] | undefined) => {
      setFailure(null);
      const next = { ...editsRef.current, [questionId]: value ?? null };
      editsRef.current = next;
      writeKeptDraft(draftKey, next);
      setEdits(next);
    },
    [draftKey],
  );
  const discard = useCallback(() => {
    editsRef.current = {};
    writeKeptDraft(draftKey, null);
    setEdits({});
  }, [draftKey]);

  // A save that lands after this surface closed (or another form opened in
  // its place) must not close whatever is open by then.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const saveKey = useMemo(() => formSaveKey(messageId), [messageId]);
  const saving = useIsMutating({ mutationKey: saveKey }) > 0;
  const save = useMutation({
    mutationKey: formSaveKey(messageId),
    retry: false,
    mutationFn: async (answers: FormAnswers) => {
      const next = await saveFormResponse(apiClient, messageId, answers);
      if (mounted.current) {
        queryClient.setQueryData(formResponseKey(messageId), next);
      } else {
        await queryClient.invalidateQueries({
          queryKey: formResponseKey(messageId),
        });
      }
      refreshNeedsYou(queryClient);
      return next;
    },
  });
  const ready = synced && !saving;

  const send = async () => {
    if (closed || sending || !loaded || !ready) return;
    if (problemCount > 0) {
      setShowProblems(true);
      return;
    }
    setSending(true);
    setFailure(null);
    // The draft leaves the store while the save is out, so the form opened
    // again meanwhile can't send it twice; it comes back if the save fails.
    const sent = editsRef.current;
    writeKeptDraft(draftKey, null);
    try {
      await save.mutateAsync(formAnswersForSave(payload.questions, current));
      onSent(formSentLine(answered));
      if (mounted.current) onDone();
    } catch (cause) {
      if (
        Object.keys(sent).length > 0 &&
        readKeptDraft(draftKey) === undefined
      ) {
        writeKeptDraft(draftKey, sent);
      }
      if (!mounted.current) return;
      setFailure(
        actionFailure(
          cause,
          cause instanceof Error && cause.message
            ? cause.message
            : FORM_PAGE_WORDS.sendFailed,
        ),
      );
    } finally {
      if (mounted.current) setSending(false);
    }
  };

  return {
    closed,
    /** "Closes Friday", or Closed, for the type line. */
    deadline,
    /** The line above the questions: who sees the answers, or a closed form's. */
    notice: formPageNotice(closed, loaded, answered),
    /** Why the answers on screen may be behind the server's, or `null`. */
    note,
    /** The note's reason: `offline` draws the no-connection symbol. */
    read,
    /** No answers on screen yet and no final error. */
    pending: response.isPending,
    loaded,
    /** The read failed before any answers came. */
    loadError: !loaded && !response.isPending ? response.error : null,
    retry: () => void response.refetch(),
    answered,
    current,
    /** The member changed an answer that hasn't gone out: closing asks first. */
    changed: !closed && !sending && Object.keys(edits).length > 0,
    /** A question's problem, once Send was pressed with problems. */
    problemOf: (questionId: string): string | undefined =>
      showProblems ? problems[questionId] : undefined,
    /** Beside the commit: how many still need an answer, once pressed. */
    problemLine:
      showProblems && problemCount > 0
        ? formProblemCountLine(problemCount)
        : null,
    /** Why the last send failed, for the error toast; `send` tries again. */
    failure,
    /** The questions can't be changed: closed, sending, or still reading. */
    readOnly: closed || sending || !ready,
    sending,
    /** Why Send can't be pressed yet, or `null`. */
    sendUnmet: !loaded || !ready ? FORM_PAGE_WORDS.loadingAnswers : null,
    sendLabel: formSendLabel(answered),
    setAnswer,
    /** The member chose to throw the unsent edits away: they aren't kept. */
    discard,
    send,
  };
}

/**
 * The kept-drafts form name a form's unsent answers are kept under
 * (`useKeptDraftKeys().draft`), one per form message.
 */
export function formAnswersDraftForm(messageId: string): string {
  return `form-answers:${messageId}`;
}

/**
 * A form's responses, for the member who posted it (#3926 step 4): read
 * fresh on every open (no `staleTime`), since answers keep arriving and
 * nothing pushes them. Names are the label each member has everywhere else
 * (`actorLabel`), so an unnamed member is never shown as one who left.
 */
export function useFormResponses(messageId: string, payload: FormPayload) {
  const apiClient = useFrappClient();
  const now = useNow();
  const query = useQuery({
    queryKey: formResponsesKey(messageId),
    queryFn: () => fetchFormResponses(apiClient, messageId),
    refetchOnMount: "always",
  });
  const { nameFor } = useMemberDisplayNames();
  const labelOf = useCallback<MemberLabel>(
    (userId) => actorLabel(userId, nameFor) ?? MORE_CARD_WORDS.aMember,
    [nameFor],
  );
  const data = query.data;
  const summary = useMemo(
    () => (data ? summarizeFormResponses(payload, data.responses) : null),
    [payload, data],
  );
  return {
    query,
    data,
    deadline: formDeadlineLine(payload, now),
    count: data ? data.responses.length : null,
    summary,
    labelOf,
    /** The rows an export hands over: one per response, first answered first. */
    exportRows: () =>
      data ? formResponsesExportRows(payload, data.responses, labelOf) : [],
    filenamePrefix: cardExportFilenamePrefix("form", payload.title),
  };
}

/**
 * The form's save, under its answers' key (`formResponseKey`) so a save
 * still in flight holds a reopened form, whichever app's screen started it.
 * Written out so the mutation-key scan (#3393) can read its root.
 */
function formSaveKey(messageId: string) {
  return ["chat", "form-response", messageId, "save"] as const;
}
