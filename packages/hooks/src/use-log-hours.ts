import { useRef, useState } from "react";
import { can } from "@repo/validation";
import { failureLine } from "./error-copy";
import {
  emptyLogDraft,
  logHoursBody,
  logHoursUnmet,
  proofPathRefusedOf,
  proofRequired,
  receiptRequiredOf,
  PROFILE_RECORDS_WORDS as WORDS,
  type LogHoursDraft,
} from "./profile-records";
import {
  actionFailure,
  type ActionFailure,
  type SaysToasts,
} from "./use-failure-line";
import { useOrgConfig } from "./use-org-config";
import {
  useCreateServiceEntry,
  useRequestServiceProofUploadUrl,
} from "./use-service-entries";
import { usePermissionList } from "./use-user";

/** Asks where a proof's bytes go. */
export type RequestProofUpload = ReturnType<
  typeof useRequestServiceProofUploadUrl
>["mutateAsync"];

/**
 * Log hours, on web (`log-hours-dialog.tsx`) and the phone
 * (`log-hours-sheet.tsx`): what is typed, the proof, what still holds Send,
 * and sending it. The hook lives with the page, not the open form, so a
 * close keeps the draft for the next open, which says it was restored.
 *
 * Send is greyed until each part is there, proof included when the chapter
 * asks for it: an officer's config says so up front; a member can't read it,
 * so for them it greys once the API has said the chapter asks
 * (`proofRequired`). The proof goes up on Send, so a changed mind leaves no
 * file behind, and once up it is kept for a retry rather than sent twice.
 *
 * While it sends, what is in the form is what is going, so nothing changes it
 * or lets it go (#8900): both apps grey the form, and a change that still
 * arrives does nothing.
 *
 * `F` is what the app's picker hands back: web's file, the phone's photo.
 */
export function useLogHoursForm<F>({
  upload,
  toast,
}: {
  /**
   * Puts the proof's bytes up: the path they went to, or why they didn't. A
   * throw is a failed send like any other.
   */
  upload: (
    file: F,
    request: RequestProofUpload,
  ) => Promise<{ path: string } | ActionFailure>;
  toast: SaysToasts["toast"];
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<LogHoursDraft>(() => emptyLogDraft());
  /** A proof picked on this visit, and where its bytes went once they're up. */
  const [proof, setProof] = useState<{ file: F; path: string | null } | null>(
    null,
  );
  // Opened on what an earlier visit left: the form says so, with the one way
  // to throw it away, since a close keeps it.
  const [restored, setRestored] = useState(false);
  const permissions = usePermissionList();
  const config = useOrgConfig({
    enabled: open && can("chapter-config:view", permissions),
  });
  const requestUpload = useRequestServiceProofUploadUrl();
  const create = useCreateServiceEntry();
  const [refusedForProof, setRefusedForProof] = useState(false);
  const [failure, setFailure] = useState<ActionFailure | string | null>(null);
  const [sending, setSending] = useState(false);
  // Claimed in the press: a second press landing before the next draw would
  // still read `sending` as false, and log the hours twice.
  const sendingNow = useRef(false);

  const required = proofRequired({
    workflows: config.data?.workflows,
    refusedForProof,
  });
  const unmet = logHoursUnmet(draft, { required, added: proof !== null });
  const changed = draft.description.trim() !== "" || proof !== null;

  const empty = () => {
    setDraft(emptyLogDraft());
    setProof(null);
    setRestored(false);
  };
  // The form stays mounted while it is closed, so its failure goes with it.
  const hide = () => {
    setFailure(null);
    setOpen(false);
  };

  const send = async () => {
    if (unmet || sendingNow.current) return;
    sendingNow.current = true;
    setSending(true);
    setFailure(null);
    const wentTo = (path: string | null) =>
      setProof((now) => now && { ...now, path });
    try {
      let path = proof?.path ?? null;
      if (proof && !path) {
        const put = await upload(proof.file, requestUpload.mutateAsync);
        if (!("path" in put)) {
          setFailure(put);
          return;
        }
        path = put.path;
        wentTo(path);
      }
      await create.mutateAsync(logHoursBody(draft, path));
      toast({ line: WORDS.sent });
      setOpen(false);
      empty();
    } catch (error) {
      if (receiptRequiredOf(error)) {
        // The form asks for proof from here on, and Send waits for it.
        setRefusedForProof(true);
        setFailure(`${WORDS.sendFailed}. ${WORDS.unmetProof}.`);
      } else {
        // The next Send puts the proof up afresh.
        if (proofPathRefusedOf(error)) wentTo(null);
        setFailure(actionFailure(error, failureLine(error, WORDS.sendFailed)));
      }
    } finally {
      sendingNow.current = false;
      setSending(false);
    }
  };

  return {
    open,
    draft,
    /** The picked proof, as the app's picker handed it over. */
    proof: proof?.file ?? null,
    restored,
    /** Something typed or picked would be lost. */
    changed,
    /** The chapter asks for proof. */
    required,
    /** What still holds Send, or `null`. */
    unmet,
    sending,
    failure,
    /** Opens the form, on `from` when it is a new start ("Log it again"). */
    show: (from?: LogHoursDraft) => {
      if (from) {
        setDraft(from);
        setProof(null);
        setRestored(false);
      } else {
        setRestored(changed);
      }
      setOpen(true);
    },
    /** Closes it and keeps the draft; nothing while it sends. */
    close: () => {
      if (!sending) hide();
    },
    /** Closes it and lets the draft go. */
    discard: () => {
      if (sendingNow.current) return;
      hide();
      empty();
    },
    /** Lets a restored draft go, and stays open. */
    empty: () => {
      if (!sendingNow.current) empty();
    },
    edit: (patch: Partial<LogHoursDraft>) => {
      if (sendingNow.current) return;
      setFailure(null);
      setDraft({ ...draft, ...patch });
    },
    addProof: (file: F) => {
      if (sendingNow.current) return;
      setFailure(null);
      setProof({ file, path: null });
    },
    removeProof: () => {
      if (!sendingNow.current) setProof(null);
    },
    /** What was picked can't be proof, and why. */
    refuseProof: (why: string) => setFailure(why),
    send: () => void send(),
  };
}
