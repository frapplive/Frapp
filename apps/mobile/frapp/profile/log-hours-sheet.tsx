import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  LOG_HOURS_CHOICES,
  LOG_MINUTES_CHOICES,
  PROFILE_RECORDS_WORDS as WORDS,
  RECORD_COLORS,
} from "@repo/hooks/profile-records";
import {
  useLogHoursForm,
  type RequestProofUpload,
} from "@repo/hooks/use-log-hours";
import { SERVICE_DESCRIPTION_MAX_LENGTH } from "@repo/validation";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import { pickProofPhoto, uploadProofPhoto } from "@/lib/more/service-proof";
import { paper, ticket } from "@repo/theme/paper";
import { space, text } from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import { DateField } from "@repo/ui/phone/date-field";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { PaperField } from "@repo/ui/phone/paper-field";
import { Picker } from "@repo/ui/phone/picker";
import { Plate, PlatePicks, PlateTile } from "@repo/ui/phone/plate";
import { pressTag } from "@repo/ui/phone/press-name";
import { Sheet } from "@repo/ui/phone/sheet";
import { Symbol } from "@repo/ui/phone/symbol";
import { toast } from "@repo/ui/phone/toast";
import { DraftRestored } from "@repo/ui/phone/unsaved-guard";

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
 * the same card with the same picks. What it holds, what greys Send for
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
        <Plate
          color={ticket[RECORD_COLORS.service].stub}
          writing
          name={(at) => (
            <PaperField
              at={at}
              role="displaySmall"
              label={WORDS.what}
              value={draft.description}
              editable={!sending}
              maxLength={SERVICE_DESCRIPTION_MAX_LENGTH}
              onChange={(description) => edit({ description })}
            />
          )}
        >
          <View>
            <PlatePicks>
              <DateField
                size="small"
                label={WORDS.day}
                disabled={sending}
                value={draft.day}
                onChange={(day) => edit({ day })}
              />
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
            </PlatePicks>
            <PlateTile
              lead={<Symbol name="camera" tint={paper.inkLight} />}
              words={proof?.filename ?? WORDS.addPhoto}
              end={
                proof ? (
                  <IconButton
                    surface="card"
                    size="small"
                    symbol="close"
                    label={WORDS.removeProof}
                    disabled={sending}
                    onPress={form.removeProof}
                  />
                ) : form.required ? (
                  <Text style={styles.required}>{WORDS.required}</Text>
                ) : null
              }
              around={(tile) =>
                proof ? (
                  tile
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      form.required
                        ? `${WORDS.addPhoto}, ${WORDS.required}`
                        : WORDS.addPhoto
                    }
                    {...pressTag("log-hours: add a photo")}
                    disabled={sending}
                    onPress={() => void pick()}
                  >
                    {tile}
                  </Pressable>
                )
              }
            />
          </View>
        </Plate>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: space[3], paddingBottom: space[2] },
  required: {
    ...text("label"),
    color: paper.inkLight,
    paddingRight: space[2.5],
  },
});
