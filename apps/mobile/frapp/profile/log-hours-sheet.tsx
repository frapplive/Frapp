import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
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
import { can, SERVICE_DESCRIPTION_MAX_LENGTH } from "@repo/validation";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import {
  pickProofPhoto,
  proofPathRefusedOf,
  receiptRequiredOf,
  uploadProofPhoto,
} from "@/lib/more/service-proof";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../ui/failure-toast";
import { TextField } from "../ui/field";
import { Picker } from "../ui/picker";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";
import { DraftRestored } from "../ui/unsaved-guard";

/** A photo picked on this visit, and where its bytes went once they're up. */
type Proof = { image: PickedImage; path: string | null };

/**
 * Log hours on the phone (#6454 step 3D6, #7438; R15Profile, "Logging
 * hours"): web's `apps/web/frapp/profile/log-hours-dialog.tsx` as a sheet,
 * the same fields in the same order. Send for approval is greyed until what,
 * how long and, when the chapter asks for it, proof are there: an officer's
 * config says so up front, and for a member it greys for proof once the API has
 * said the chapter asks (`proofRequired`).
 *
 * Proof is a photo, through today's pick and signed upload
 * (`lib/more/service-proof.ts`), sent up on Send and kept for a retry. A
 * close keeps the draft for the next open, so the sheet asks nothing; the
 * next open says "Draft restored" with Discard beside it.
 */
export function useLogHoursSheet() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<LogHoursDraft>(() => emptyLogDraft());
  const [proof, setProof] = useState<Proof | null>(null);
  // Opened on what an earlier visit left: it says so, with the one way to
  // throw it away (`DraftRestored`), since a close keeps it.
  const [restored, setRestored] = useState(false);
  const empty = () => {
    setDraft(emptyLogDraft());
    setProof(null);
    setRestored(false);
  };
  return {
    /** Opens the sheet, on `from` when it is a new start ("Log it again"). */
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
    sheet: (
      <LogHoursSheet
        open={open}
        onClose={() => setOpen(false)}
        draft={draft}
        onDraft={setDraft}
        proof={proof}
        onProof={setProof}
        restored={restored}
        onDiscard={empty}
        onDone={() => {
          setOpen(false);
          empty();
        }}
      />
    ),
  };
}

function LogHoursSheet({
  open,
  onClose,
  draft,
  onDraft,
  proof,
  onProof,
  restored,
  onDiscard,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  draft: LogHoursDraft;
  onDraft: (draft: LogHoursDraft) => void;
  proof: Proof | null;
  onProof: (proof: Proof | null) => void;
  /** It opened on a kept draft: offer to throw it away. */
  restored: boolean;
  onDiscard: () => void;
  onDone: () => void;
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

  const required = proofRequired({
    workflows: config.data?.workflows,
    refusedForProof,
  });
  const unmet = logHoursUnmet(draft, { required, added: proof !== null });
  const edit = (patch: Partial<LogHoursDraft>) => {
    setFailure(null);
    onDraft({ ...draft, ...patch });
  };

  const pick = async () => {
    const picked = await pickProofPhoto();
    if (picked.status === "picked") {
      setFailure(null);
      onProof({ image: picked.image, path: null });
    } else if (picked.status === "refused") {
      setFailure(picked.reason);
    }
  };

  const send = async () => {
    if (unmet || sending) return;
    setSending(true);
    setFailure(null);
    try {
      let path = proof?.path ?? null;
      if (proof && !path) {
        const uploaded = await uploadProofPhoto(proof.image, (body) =>
          requestUpload.mutateAsync(body),
        );
        if (uploaded.status === "refused") {
          setFailure({ line: uploaded.reason, retry: uploaded.retryable });
          return;
        }
        path = uploaded.storagePath;
        onProof({ ...proof, path });
      }
      await create.mutateAsync(logHoursBody(draft, path));
      toast({ line: WORDS.sent });
      onDone();
    } catch (error) {
      if (receiptRequiredOf(error)) {
        // The sheet asks for the photo from here on, and Send waits for it.
        setRefusedForProof(true);
        setFailure(`${WORDS.sendFailed}. ${WORDS.unmetProof}.`);
      } else {
        // A path the API turned down can't win again: the next Send
        // uploads the photo afresh.
        if (proof && proofPathRefusedOf(error))
          onProof({ ...proof, path: null });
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

  return (
    <Sheet
      open={open}
      onClose={() => {
        if (sending) return;
        // The sheet stays mounted while it is closed, so its failure goes
        // with it.
        setFailure(null);
        onClose();
      }}
      title={WORDS.logTitle}
      // The draft lives in `useLogHoursSheet` and survives a close, so a
      // close loses nothing and asks nothing.
      changed={false}
      commit={{
        label: WORDS.send,
        unmet,
        pending: sending,
        onPress: () => void send(),
      }}
    >
      <View style={styles.sheet}>
        {restored ? <DraftRestored onDiscard={onDiscard} /> : null}
        <View style={styles.field}>
          <Text style={styles.label}>{WORDS.what}</Text>
          <TextField
            value={draft.description}
            placeholder={WORDS.whatPlaceholder}
            accessibilityLabel={WORDS.what}
            maxLength={SERVICE_DESCRIPTION_MAX_LENGTH}
            onChangeText={(description) => edit({ description })}
          />
        </View>
        <View style={styles.line}>
          <Text style={styles.lineLabel}>{WORDS.day}</Text>
          <DateField
            size="small"
            label={WORDS.day}
            value={draft.day}
            onChange={(day) => edit({ day })}
          />
        </View>
        <View style={styles.line}>
          <Text style={styles.lineLabel}>{WORDS.howLong}</Text>
          <View style={styles.values}>
            <Picker
              size="small"
              label={WORDS.hours}
              value={String(draft.hours)}
              onChange={(hours) => edit({ hours: Number(hours) })}
              options={LOG_HOURS_CHOICES.map((count) => ({
                value: String(count),
                label: WORDS.hoursChoice(count),
              }))}
            />
            <Picker
              size="small"
              label={WORDS.minutes}
              value={String(draft.minutes)}
              onChange={(minutes) => edit({ minutes: Number(minutes) })}
              options={LOG_MINUTES_CHOICES.map((count) => ({
                value: String(count),
                label: WORDS.minutesChoice(count),
              }))}
            />
          </View>
        </View>
        <View style={styles.line}>
          <Text style={styles.lineLabel}>{WORDS.proof}</Text>
          <View style={styles.values}>
            {proof ? (
              <Chip
                label={proof.image.filename}
                onRemove={sending ? undefined : () => onProof(null)}
                removeLabel={WORDS.removeProof}
              />
            ) : (
              <Button
                variant="quiet"
                size="small"
                symbol="camera"
                label={WORDS.addPhoto}
                onPress={() => void pick()}
              />
            )}
            {required ? <Chip label={WORDS.required} /> : null}
          </View>
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: space[3], paddingBottom: space[2] },
  field: { gap: space[2] },
  label: { ...text("meta"), color: color.textMuted },
  line: { flexDirection: "row", alignItems: "center", gap: space[4] },
  lineLabel: {
    ...text("meta"),
    width: size.timeColumn,
    color: color.textMuted,
  },
  values: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
});
