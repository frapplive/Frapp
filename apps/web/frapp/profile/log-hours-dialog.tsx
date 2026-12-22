"use client";

import { useRef, useState } from "react";
import { codeOf, statusOf } from "@repo/api-sdk";
import {
  putSignedUpload,
  useCreateServiceEntry,
  useOrgConfig,
  usePermissionList,
  useRequestServiceProofUploadUrl,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  emptyLogDraft,
  LOG_HOURS_CHOICES,
  LOG_MINUTES_CHOICES,
  logHoursBody,
  logHoursUnmet,
  proofRequired,
  PROFILE_RECORDS_WORDS as WORDS,
  type LogHoursDraft,
} from "@repo/hooks/profile-records";
import {
  acceptAttribute,
  can,
  inspectUploadFile,
  MAX_UPLOAD_LABEL,
  readSignedUpload,
  SERVICE_DESCRIPTION_MAX_LENGTH,
  SERVICE_RECEIPT_REQUIRED_CODE,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { Dialog } from "../ui/dialog";
import {
  actionFailure,
  useFailureToast,
  type ActionFailure,
} from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import { DateField } from "../ui/date-field";
import { Picker } from "../ui/picker";
import { toast } from "../ui/toast";
import { DraftRestored, useUnsavedGuard } from "../ui/unsaved-guard";

/** A proof picked on this visit, and where its bytes went once they're up. */
type Proof = { file: File; contentType: string; path: string | null };

/**
 * Log hours (#6454 step 3D6, #7438; R15Profile, "Logging hours"): what you
 * did, the day, how long, and proof. Send for approval stays greyed until
 * each is there, proof included when the chapter asks for it (principle
 * 13): an officer's config says so up front; a member can't read it, so for
 * them it is greyed for proof once the API has said the chapter asks
 * (`proofRequired`).
 *
 * Leaving by Escape or a click away keeps what was typed for the next open
 * (the draft lives with the hook); Cancel with something typed asks first.
 * The proof goes up on Send, so a changed mind leaves no file behind, and
 * once up it is kept for a retry rather than sent twice.
 *
 * The phone's `frapp/profile/log-hours-sheet.tsx` is this form as a sheet.
 */
export function useLogHours() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<LogHoursDraft>(() => emptyLogDraft());
  const [proof, setProof] = useState<Proof | null>(null);
  const [restored, setRestored] = useState(false);
  const empty = () => {
    setDraft(emptyLogDraft());
    setProof(null);
    setRestored(false);
  };
  return {
    /** Opens the form, on `from` when it is a new start ("Log it again"). */
    open: (from?: LogHoursDraft) => {
      if (from) {
        setDraft(from);
        setProof(null);
        setRestored(false);
      } else {
        setRestored(draft.description.trim() !== "" || proof !== null);
      }
      setOpen(true);
    },
    dialog: (
      <LogHoursDialog
        open={open}
        onOpenChange={setOpen}
        draft={draft}
        onDraft={setDraft}
        proof={proof}
        onProof={setProof}
        restored={restored}
        onDiscard={empty}
        onSent={() => {
          setOpen(false);
          empty();
        }}
      />
    ),
  };
}

function LogHoursDialog({
  open,
  onOpenChange,
  draft,
  onDraft,
  proof,
  onProof,
  restored,
  onDiscard,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: LogHoursDraft;
  onDraft: (draft: LogHoursDraft) => void;
  proof: Proof | null;
  onProof: (proof: Proof | null) => void;
  /** It opened on a kept draft: offer to throw it away. */
  restored: boolean;
  onDiscard: () => void;
  onSent: () => void;
}) {
  const permissions = usePermissionList();
  const config = useOrgConfig({
    enabled: open && can("chapter-config:view", permissions),
  });
  const requestUpload = useRequestServiceProofUploadUrl();
  const create = useCreateServiceEntry();
  const [refusedForProof, setRefusedForProof] = useState(false);
  const [failure, setFailure] = useState<ActionFailure | string | null>(null);
  const [sending, setSending] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);

  const required = proofRequired({
    workflows: config.data?.workflows,
    refusedForProof,
  });
  const unmet = logHoursUnmet(draft, { required, added: proof !== null });
  const changed = draft.description.trim() !== "" || proof !== null;
  const guard = useUnsavedGuard({ changed });
  const edit = (patch: Partial<LogHoursDraft>) => {
    setFailure(null);
    onDraft({ ...draft, ...patch });
  };

  const pick = (file: File) => {
    const inspected = inspectUploadFile("proof", file);
    if (!inspected.ok) {
      setFailure(
        inspected.reason === "size"
          ? `${WORDS.proofTooLarge}. Use one up to ${MAX_UPLOAD_LABEL}.`
          : WORDS.proofWrongType,
      );
      return;
    }
    setFailure(null);
    onProof({ file, contentType: inspected.contentType, path: null });
  };

  const send = async () => {
    if (unmet || sending) return;
    setSending(true);
    setFailure(null);
    try {
      let path = proof?.path ?? null;
      if (proof && !path) {
        const ticket = await requestUpload.mutateAsync({
          filename: proof.file.name,
          content_type: proof.contentType,
          size_bytes: proof.file.size,
        });
        const signed = readSignedUpload(ticket);
        await putSignedUpload({
          signedUrl: signed.signedUrl,
          body: proof.file,
          contentType: proof.contentType,
        });
        path = signed.storagePath;
        onProof({ ...proof, path });
      }
      await create.mutateAsync(logHoursBody(draft, path));
      toast({ line: WORDS.sent });
      onSent();
    } catch (error) {
      if (
        statusOf(error) === 400 &&
        codeOf(error) === SERVICE_RECEIPT_REQUIRED_CODE
      ) {
        setRefusedForProof(true);
        setFailure(`${WORDS.sendFailed}. ${WORDS.unmetProof}.`);
      } else {
        // A path the API turned down (any other 400) can't win again: the
        // next Send uploads the file afresh, as the phone's sheet does.
        if (proof && statusOf(error) === 400) onProof({ ...proof, path: null });
        setFailure(actionFailure(error, failureLine(error, WORDS.sendFailed)));
      }
    } finally {
      setSending(false);
    }
  };
  useFailureToast(failure, {
    track: "log-hours: not sent",
    retry: () => void send(),
  });

  // The form stays mounted while it is closed, so its failure goes with it.
  const close = () => {
    setFailure(null);
    onOpenChange(false);
  };
  const leave = () =>
    guard.attempt(() => {
      close();
      onSent();
    });

  return (
    <>
      <Dialog
        open={open}
        busy={sending}
        onOpenChange={(next) => {
          // Escape and a click away keep the draft; nothing is asked.
          if (!next && sending) return;
          if (next) onOpenChange(true);
          else close();
        }}
        title={WORDS.logTitle}
        size="wide"
        actions={
          <>
            <Button size="small" onClick={leave} disabled={sending}>
              {WORDS.cancel}
            </Button>
            <Button
              size="small"
              variant="main"
              unmet={unmet}
              pending={sending}
              onClick={() => void send()}
            >
              {WORDS.send}
            </Button>
          </>
        }
      >
        <div className="fr:flex fr:flex-col fr:gap-4">
          {restored ? <DraftRestored onDiscard={onDiscard} /> : null}
          <Field label={WORDS.what}>
            <TextField
              size="base"
              value={draft.description}
              placeholder={WORDS.whatPlaceholder}
              maxLength={SERVICE_DESCRIPTION_MAX_LENGTH}
              onChange={(event) => edit({ description: event.target.value })}
            />
          </Field>
          <dl className="fr:m-0 fr:flex fr:flex-col fr:gap-3">
            <div className="fr:flex fr:items-center fr:gap-4">
              <dt className="fr:w-16 fr:shrink-0 fr:text-meta fr:text-text-muted">
                {WORDS.day}
              </dt>
              <dd className="fr:m-0">
                <DateField
                  label={WORDS.day}
                  value={draft.day}
                  onChange={(day) => edit({ day })}
                />
              </dd>
            </div>
            <div className="fr:flex fr:items-center fr:gap-4">
              <dt className="fr:w-16 fr:shrink-0 fr:text-meta fr:text-text-muted">
                {WORDS.howLong}
              </dt>
              <dd className="fr:m-0 fr:flex fr:flex-wrap fr:gap-2 fr:pointer-coarse:gap-y-4.5">
                <Picker
                  label={WORDS.hours}
                  value={String(draft.hours)}
                  onChange={(hours) => edit({ hours: Number(hours) })}
                  options={LOG_HOURS_CHOICES.map((count) => ({
                    value: String(count),
                    label: WORDS.hoursChoice(count),
                  }))}
                />
                <Picker
                  label={WORDS.minutes}
                  value={String(draft.minutes)}
                  onChange={(minutes) => edit({ minutes: Number(minutes) })}
                  options={LOG_MINUTES_CHOICES.map((count) => ({
                    value: String(count),
                    label: WORDS.minutesChoice(count),
                  }))}
                />
              </dd>
            </div>
            <div className="fr:flex fr:items-center fr:gap-4">
              <dt className="fr:w-16 fr:shrink-0 fr:text-meta fr:text-text-muted">
                {WORDS.proof}
              </dt>
              <dd className="fr:m-0 fr:flex fr:min-w-0 fr:flex-wrap fr:items-center fr:gap-2 fr:pointer-coarse:gap-y-4.5">
                {proof ? (
                  <Chip
                    onRemove={sending ? undefined : () => onProof(null)}
                    removeLabel={WORDS.removeProof}
                    className="fr:min-w-0 fr:max-w-full"
                  >
                    {proof.file.name}
                  </Chip>
                ) : (
                  <Button size="small" onClick={() => input.current?.click()}>
                    {WORDS.addProof}
                  </Button>
                )}
                {required ? <Chip>{WORDS.required}</Chip> : null}
              </dd>
            </div>
          </dl>
        </div>
        <input
          ref={input}
          type="file"
          hidden
          accept={acceptAttribute("proof")}
          aria-label={WORDS.addProof}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) pick(file);
          }}
        />
      </Dialog>
      {guard.dialog}
    </>
  );
}
