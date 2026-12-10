import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  useCreateServiceEntry,
  useOrgConfig,
  usePermissionList,
  useRequestServiceProofUploadUrl,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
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
import { TextField } from "../ui/field";
import { Picker } from "../ui/picker";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";
import { useUnsavedGuard } from "../ui/unsaved-guard";

/** A photo picked on this visit, and where its bytes went once they're up. */
type Proof = { image: PickedImage; path: string | null };

/**
 * Log hours on the phone (#6454 step 3D6, #7438; R15Profile, "Logging
 * hours"): web's `apps/web/frapp/profile/log-hours-dialog.tsx` as a sheet,
 * the same fields in the same order. Send for approval is greyed until what,
 * how long and, when the chapter asks for it, proof are there (principle
 * 13): an officer's config says so up front, and for a member it greys for
 * proof once the API has said the chapter asks (`proofRequired`).
 *
 * Proof is a photo, through today's pick and signed upload
 * (`lib/more/service-proof.ts`), sent up on Send and kept for a retry. A
 * swipe away keeps the draft for the next open; Cancel with something
 * typed asks first.
 */
export function useLogHoursSheet() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<LogHoursDraft>(() => emptyLogDraft());
  const [proof, setProof] = useState<Proof | null>(null);
  return {
    /** Opens the sheet, on `from` when it is a new start ("Log it again"). */
    open: (from?: LogHoursDraft) => {
      if (from) {
        setDraft(from);
        setProof(null);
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
        onDone={() => {
          setOpen(false);
          setDraft(emptyLogDraft());
          setProof(null);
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
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  draft: LogHoursDraft;
  onDraft: (draft: LogHoursDraft) => void;
  proof: Proof | null;
  onProof: (proof: Proof | null) => void;
  onDone: () => void;
}) {
  const permissions = usePermissionList();
  const config = useOrgConfig({
    enabled: open && can("chapter-config:view", permissions),
  });
  const requestUpload = useRequestServiceProofUploadUrl();
  const create = useCreateServiceEntry();
  const [refusedForProof, setRefusedForProof] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const required = proofRequired({
    workflows: config.data?.workflows,
    refusedForProof,
  });
  const unmet = logHoursUnmet(draft, { required, added: proof !== null });
  const changed = draft.description.trim() !== "" || proof !== null;
  const guard = useUnsavedGuard({ changed });
  const edit = (patch: Partial<LogHoursDraft>) => {
    setProblem(null);
    onDraft({ ...draft, ...patch });
  };

  const pick = async () => {
    const picked = await pickProofPhoto();
    if (picked.status === "picked") {
      setProblem(null);
      onProof({ image: picked.image, path: null });
    } else if (picked.status === "refused") {
      setProblem(picked.reason);
    }
  };

  const send = async () => {
    if (unmet || sending) return;
    setSending(true);
    setProblem(null);
    try {
      let path = proof?.path ?? null;
      if (proof && !path) {
        const uploaded = await uploadProofPhoto(proof.image, (body) =>
          requestUpload.mutateAsync(body),
        );
        if (uploaded.status === "refused") {
          setProblem(uploaded.reason);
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
        setRefusedForProof(true);
        setProblem(WORDS.unmetProof);
      } else {
        // A path the API turned down can't win again: the next Send
        // uploads the photo afresh.
        if (proof && proofPathRefusedOf(error))
          onProof({ ...proof, path: null });
        setProblem(`${WORDS.sendFailed}. ${errorCopy(error)}`);
      }
    } finally {
      setSending(false);
    }
  };

  const cancel = () => {
    if (sending) return;
    guard.attempt(onDone);
  };

  return (
    <>
      <Sheet
        open={open}
        onClose={() => (sending ? undefined : onClose())}
        label={WORDS.logTitle}
      >
        <View style={styles.sheet}>
          <Text accessibilityRole="header" style={styles.title}>
            {WORDS.logTitle}
          </Text>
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
              label={WORDS.day}
              value={draft.day}
              onChange={(day) => edit({ day })}
            />
          </View>
          <View style={styles.line}>
            <Text style={styles.lineLabel}>{WORDS.howLong}</Text>
            <View style={styles.values}>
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
                  size="base"
                  symbol="camera"
                  label={WORDS.addPhoto}
                  onPress={() => void pick()}
                />
              )}
              {required ? <Chip label={WORDS.required} /> : null}
            </View>
          </View>
          {problem ? (
            <Text accessibilityLiveRegion="polite" style={styles.problem}>
              {problem}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button variant="quiet" label={WORDS.cancel} onPress={cancel} />
            <Button
              variant="main"
              label={WORDS.send}
              unmet={unmet}
              pending={sending}
              onPress={() => void send()}
            />
          </View>
        </View>
      </Sheet>
      {guard.dialog}
    </>
  );
}

const styles = StyleSheet.create({
  sheet: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  title: { ...text("title"), color: color.text },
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
  problem: { ...text("meta"), color: color.bad },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: space[2],
  },
});
