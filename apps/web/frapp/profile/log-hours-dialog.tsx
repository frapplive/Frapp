"use client";

import { useRef } from "react";
import { putSignedUpload } from "@repo/hooks";
import {
  LOG_HOURS_CHOICES,
  LOG_MINUTES_CHOICES,
  PROFILE_RECORDS_WORDS as WORDS,
} from "@repo/hooks/profile-records";
import {
  useLogHoursForm,
  type RequestProofUpload,
} from "@repo/hooks/use-log-hours";
import {
  acceptAttribute,
  inspectUploadFile,
  MAX_UPLOAD_LABEL,
  readSignedUpload,
  SERVICE_DESCRIPTION_MAX_LENGTH,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { Dialog } from "../ui/dialog";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import { DateField } from "../ui/date-field";
import { Picker } from "../ui/picker";
import { toast } from "../ui/toast";
import { DraftRestored, useUnsavedGuard } from "../ui/unsaved-guard";

type ProofFile = { file: File; contentType: string };

/** Puts a proof's bytes up, and says where they went. */
async function uploadProof(
  { file, contentType }: ProofFile,
  request: RequestProofUpload,
) {
  const ticket = await request({
    filename: file.name,
    content_type: contentType,
    size_bytes: file.size,
  });
  const signed = readSignedUpload(ticket);
  await putSignedUpload({
    signedUrl: signed.signedUrl,
    body: file,
    contentType,
  });
  return { path: signed.storagePath };
}

/**
 * Log hours (#6454 step 3D6, #7438; R15Profile, "Logging hours"): what you
 * did, the day, how long, and proof. What it holds, what greys Send for
 * approval and sending it are `useLogHoursForm`'s, shared with the phone's
 * `frapp/profile/log-hours-sheet.tsx`, this form as a sheet.
 *
 * Leaving by Escape or a click away keeps what was typed for the next open;
 * Cancel with something typed asks first.
 */
export function useLogHours() {
  const form = useLogHoursForm<ProofFile>({ upload: uploadProof, toast });
  return { open: form.show, dialog: <LogHoursDialog form={form} /> };
}

function LogHoursDialog({
  form,
}: {
  form: ReturnType<typeof useLogHoursForm<ProofFile>>;
}) {
  const { draft, proof, sending, edit } = form;
  const input = useRef<HTMLInputElement | null>(null);
  const guard = useUnsavedGuard({ changed: form.changed });
  useFailureToast(form.failure, {
    track: "log-hours: not sent",
    retry: form.send,
  });

  const pick = (file: File) => {
    const inspected = inspectUploadFile("proof", file);
    if (inspected.ok) {
      form.addProof({ file, contentType: inspected.contentType });
      return;
    }
    form.refuseProof(
      inspected.reason === "size"
        ? `${WORDS.proofTooLarge}. Use one up to ${MAX_UPLOAD_LABEL}.`
        : WORDS.proofWrongType,
    );
  };

  return (
    <>
      <Dialog
        open={form.open}
        busy={sending}
        onOpenChange={(next) => {
          // Escape and a click away keep the draft; nothing is asked.
          if (!next) form.close();
        }}
        title={WORDS.logTitle}
        size="wide"
        actions={
          <>
            <Button
              size="small"
              onClick={() => guard.attempt(form.discard)}
              disabled={sending}
            >
              {WORDS.cancel}
            </Button>
            <Button
              size="small"
              variant="main"
              unmet={form.unmet}
              pending={sending}
              onClick={form.send}
            >
              {WORDS.send}
            </Button>
          </>
        }
      >
        {/* What is going out can't change on the way (#8900). */}
        <fieldset
          disabled={sending}
          className="fr:m-0 fr:flex fr:min-w-0 fr:flex-col fr:gap-4 fr:border-0 fr:p-0"
        >
          {form.restored ? <DraftRestored onDiscard={form.empty} /> : null}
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
                    onRemove={sending ? undefined : form.removeProof}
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
                {form.required ? <Chip>{WORDS.required}</Chip> : null}
              </dd>
            </div>
          </dl>
        </fieldset>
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
