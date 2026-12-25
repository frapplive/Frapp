import { StyleSheet, Text, View } from "react-native";
import {
  LOG_HOURS_CHOICES,
  LOG_MINUTES_CHOICES,
  PROFILE_RECORDS_WORDS as WORDS,
} from "@repo/hooks/profile-records";
import {
  useLogHoursForm,
  type RequestProofUpload,
} from "@repo/hooks/use-log-hours";
import { SERVICE_DESCRIPTION_MAX_LENGTH } from "@repo/validation";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import { pickProofPhoto, uploadProofPhoto } from "@/lib/more/service-proof";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { useFailureToast } from "../ui/failure-toast";
import { TextField } from "../ui/field";
import { Picker } from "../ui/picker";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";
import { DraftRestored } from "../ui/unsaved-guard";

/** Puts a proof photo's bytes up: where they went, or why they didn't. */
async function uploadProof(image: PickedImage, request: RequestProofUpload) {
  const put = await uploadProofPhoto(image, (body) => request(body));
  return put.status === "uploaded"
    ? { path: put.storagePath }
    : { line: put.reason, retry: put.retryable };
}

/**
 * Log hours on the phone (#6454 step 3D6, #7438; R15Profile, "Logging
 * hours"): web's `apps/web/frapp/profile/log-hours-dialog.tsx` as a sheet,
 * the same fields in the same order. What it holds, what greys Send for
 * approval and sending it are `useLogHoursForm`'s, shared with web.
 *
 * Proof is a photo, through the phone's own pick and signed upload
 * (`lib/more/service-proof.ts`). A close keeps the draft for the next open,
 * so the sheet asks nothing; the next open says "Draft restored" with
 * Discard beside it.
 */
export function useLogHoursSheet() {
  const form = useLogHoursForm<PickedImage>({ upload: uploadProof, toast });
  return { open: form.show, sheet: <LogHoursSheet form={form} /> };
}

function LogHoursSheet({
  form,
}: {
  form: ReturnType<typeof useLogHoursForm<PickedImage>>;
}) {
  const { draft, proof, sending, edit } = form;
  useFailureToast(form.failure, {
    track: "log-hours: not sent",
    retry: form.send,
  });
  const pick = async () => {
    const picked = await pickProofPhoto();
    if (picked.status === "picked") form.addProof(picked.image);
    else if (picked.status === "refused") form.refuseProof(picked.reason);
  };

  return (
    <Sheet
      open={form.open}
      onClose={form.close}
      title={WORDS.logTitle}
      // The draft lives in `useLogHoursForm` and survives a close, so a
      // close loses nothing and asks nothing.
      changed={false}
      busy={sending}
      commit={{
        label: WORDS.send,
        unmet: form.unmet,
        pending: sending,
        onPress: form.send,
      }}
    >
      <View style={styles.sheet}>
        {form.restored ? (
          <DraftRestored onDiscard={form.empty} disabled={sending} />
        ) : null}
        <View style={styles.field}>
          <Text style={styles.label}>{WORDS.what}</Text>
          <TextField
            value={draft.description}
            placeholder={WORDS.whatPlaceholder}
            accessibilityLabel={WORDS.what}
            disabled={sending}
            maxLength={SERVICE_DESCRIPTION_MAX_LENGTH}
            onChangeText={(description) => edit({ description })}
          />
        </View>
        <View style={styles.line}>
          <Text style={styles.lineLabel}>{WORDS.day}</Text>
          <DateField
            size="small"
            label={WORDS.day}
            disabled={sending}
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
              disabled={sending}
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
              disabled={sending}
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
                label={proof.filename}
                onRemove={sending ? undefined : form.removeProof}
                removeLabel={WORDS.removeProof}
              />
            ) : (
              <Button
                variant="quiet"
                size="small"
                symbol="camera"
                label={WORDS.addPhoto}
                pending={sending}
                onPress={() => void pick()}
              />
            )}
            {form.required ? <Chip label={WORDS.required} /> : null}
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
