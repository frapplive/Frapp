"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { putSignedUpload } from "@repo/hooks";
import {
  LOG_HOURS_CHOICES,
  LOG_MINUTES_CHOICES,
  PROFILE_RECORDS_WORDS as WORDS,
  RECORD_COLORS,
  type LogHoursDraft,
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
import { ticket } from "@repo/theme/paper";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { DateField } from "@repo/ui/web/date-field";
import { IconButton } from "@repo/ui/web/icon-button";
import { PaperField } from "@repo/ui/web/paper-field";
import { Picker } from "@repo/ui/web/picker";
import {
  Plate,
  PLATE_PRESS_CLASS,
  PlatePicks,
  PlateTile,
} from "@repo/ui/web/plate";
import { Symbol } from "@repo/ui/web/symbol";
import { toast } from "@repo/ui/web/toast";
import { DraftRestored, useUnsavedGuard } from "@repo/ui/web/unsaved-guard";
import { closeBox } from "../shell/box";
import { useMayLogHours } from "./hours-page";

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
 * Log hours (#6454 step 3D6, #7438; R15Profile, "Logging hours"), over
 * whatever page it was asked for on: what you did, written on a card, then the
 * day, how long, and proof on it. What it holds, what greys Send for approval
 * and sending it are `useLogHoursForm`'s, shared with the phone's
 * `frapp/profile/log-hours-sheet.tsx`, this form as a sheet.
 *
 * Leaving by Escape or a click away keeps what was typed for the next open;
 * Cancel with something typed asks first.
 */
export function LogHoursBox({
  box,
}: {
  box: { draft?: LogHoursDraft } | null;
}) {
  const form = useLogHoursForm<ProofFile>({ upload: uploadProof, toast });
  const shown = useMayLogHours() ? box : null;
  const follow = useEffectEvent(() =>
    shown ? form.show(shown.draft) : form.close(),
  );
  useEffect(() => follow(), [shown]);
  // Sent, cancelled or left, it closes itself.
  const { open } = form;
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) closeBox();
    wasOpen.current = open;
  }, [open]);
  return <LogHoursDialog form={form} />;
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
              label={WORDS.cancel}
              size="small"
              onClick={() => guard.attempt(form.discard)}
              disabled={sending}
            />
            <Button
              label={WORDS.send}
              size="small"
              variant="main"
              unmet={form.unmet}
              pending={sending}
              onClick={form.send}
            />
          </>
        }
      >
        {/* What is going out can't change on the way (#8900). */}
        <fieldset
          disabled={sending}
          className="fr:m-0 fr:flex fr:min-w-0 fr:flex-col fr:gap-4 fr:border-0 fr:p-0"
        >
          {form.restored ? (
            <DraftRestored onDiscard={form.empty} disabled={sending} />
          ) : null}
          <Plate
            color={ticket[RECORD_COLORS.service].stub}
            writing
            name={(atClass) => (
              <PaperField
                at={atClass}
                label={WORDS.what}
                value={draft.description}
                maxLength={SERVICE_DESCRIPTION_MAX_LENGTH}
                onChange={(description) => edit({ description })}
              />
            )}
          >
            <div>
              <PlatePicks>
                <DateField
                  label={WORDS.day}
                  value={draft.day}
                  onChange={(day) => edit({ day })}
                />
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
              </PlatePicks>
              <PlateTile
                lead={<Symbol name="camera" size="regular" />}
                words={proof?.file.name ?? WORDS.addProof}
                end={
                  proof ? (
                    <IconButton
                      symbol="close"
                      surface="card"
                      size="small"
                      label={WORDS.removeProof}
                      onClick={form.removeProof}
                    />
                  ) : form.required ? (
                    <span className="fr:pr-2.5 fr:text-label">
                      {WORDS.required}
                    </span>
                  ) : null
                }
                around={(tile) =>
                  proof ? (
                    tile
                  ) : (
                    <button
                      type="button"
                      className={PLATE_PRESS_CLASS}
                      onClick={() => input.current?.click()}
                    >
                      {tile}
                    </button>
                  )
                }
              />
            </div>
          </Plate>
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
