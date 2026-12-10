import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { localIsoDate } from "@repo/formatting";
import {
  useLogRushContact,
  type RushContactKind,
  type RushPipelineCandidate,
} from "@repo/hooks";
import {
  readKeptDraft,
  useKeptDraftKeys,
  useKeptFormDraft,
} from "@repo/hooks/kept-drafts";
import {
  RUSH_MORE_CONTACT_KINDS,
  RUSH_PROSPECT_WORDS as WORDS,
  RUSH_QUICK_CONTACT_KINDS,
} from "@repo/hooks/rush-prospect";
import {
  RUSH_CONTACT_KINDS,
  RUSH_CONTACT_KIND_LABELS,
  RUSH_CONTACT_KIND_PAST,
  RUSH_CONTACT_LOOKBACK_DAYS,
  RUSH_CONTACT_NOTE_MAX,
  shiftRushDayKey,
} from "@repo/validation";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { Field, TextArea } from "../ui/field";
import { Picker } from "../ui/picker";
import { Sheet } from "../ui/sheet";
import type { SymbolName } from "../ui/symbol";
import { failed } from "./failed";

/**
 * Each kind's symbol. The phone's set has no telephone, so a call wears
 * the activity mark until `frapp/ui/symbol.tsx` gains one.
 */
export const KIND_SYMBOLS: Record<RushContactKind, SymbolName> = {
  text: "chat",
  call: "activity",
  in_person: "people",
  social_dm: "message",
  email: "email",
  event: "event",
};

function todayKey(): string {
  return localIsoDate(new Date());
}

/**
 * Log a contact (`rush:add`), web's `LogContact` on the phone: Texted,
 * Called and Met in person log that kind today with one press, as HubSpot's
 * Log call and Pipedrive's quick activity do; More ways opens the Log a
 * contact sheet with the other kinds, and another day or a note. The
 * prospect's last contact shows it at once (`useLogRushContact` patches the
 * pipeline's prospect); no toast says it worked, only a refusal does.
 */
export function LogContact({
  candidate,
  viewerName,
}: {
  candidate: RushPipelineCandidate;
  viewerName: string | null;
}) {
  const log = useLogRushContact();
  const [open, setOpen] = useState(false);
  const quick = (kind: RushContactKind) =>
    log.mutate(
      {
        candidateId: candidate.id,
        kind,
        contactedOn: todayKey(),
        byName: viewerName ?? undefined,
      },
      { onError: failed(WORDS.failed.contact) },
    );
  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel={WORDS.logContact}
      style={styles.row}
    >
      <Text style={styles.rowLabel}>{WORDS.logContact}</Text>
      {RUSH_QUICK_CONTACT_KINDS.map((kind) => (
        <Chip
          key={kind}
          label={RUSH_CONTACT_KIND_PAST[kind]}
          onPress={() => quick(kind)}
        />
      ))}
      <Chip label={WORDS.moreKinds} onPress={() => setOpen(true)} />
      {open ? (
        <LogContactSheet
          candidate={candidate}
          viewerName={viewerName}
          onQuick={(kind) => {
            setOpen(false);
            quick(kind);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </View>
  );
}

type ContactDraft = { kind: RushContactKind; day: string; note: string };

/**
 * The longer way (web's Log a contact dialog, as a sheet): the other kinds,
 * each logged today with one press, then which kind, which day (today back
 * to 120 days) and a note. Closing it keeps what was typed for this
 * prospect (rulebook § 4); logging drops it.
 */
function LogContactSheet({
  candidate,
  viewerName,
  onQuick,
  onClose,
}: {
  candidate: RushPipelineCandidate;
  viewerName: string | null;
  onQuick: (kind: RushContactKind) => void;
  onClose: () => void;
}) {
  const log = useLogRushContact();
  const keys = useKeptDraftKeys();
  const form = `rush-contact:${candidate.id}`;
  const today = todayKey();
  const [opening] = useState(() =>
    readKeptDraft<ContactDraft>(keys.draft(form)),
  );
  const [draft, setDraft] = useState<ContactDraft>(
    opening ?? { kind: "text", day: today, note: "" },
  );
  const kept = useKeptFormDraft(form, true, draft, {
    restoredAtMount: opening !== undefined,
  });

  const submit = () => {
    kept.hold();
    // `mutateAsync`'s promise, not `mutate`'s callbacks: the sheet closes at
    // once, and TanStack drops a call's callbacks once the component that
    // made it has gone, which would lose a refusal and the held draft.
    log
      .mutateAsync({
        candidateId: candidate.id,
        kind: draft.kind,
        contactedOn: draft.day,
        note: draft.note,
        byName: viewerName ?? undefined,
      })
      .then(
        () => kept.drop(),
        (error: unknown) => {
          // Writes the draft back even after the sheet has gone.
          kept.release();
          failed(WORDS.failed.contact)(error);
        },
      );
    onClose();
  };

  return (
    <Sheet open onClose={onClose} label={WORDS.logTitle(candidate.display_name)}>
      <View style={styles.sheet}>
        <Text accessibilityRole="header" style={styles.title}>
          {WORDS.logTitle(candidate.display_name)}
        </Text>
        <View style={styles.chips}>
          {RUSH_MORE_CONTACT_KINDS.map((kind) => (
            <Chip
              key={kind}
              label={RUSH_CONTACT_KIND_PAST[kind]}
              onPress={() => onQuick(kind)}
            />
          ))}
        </View>
        <Text style={styles.section}>{WORDS.anotherDay}</Text>
        <Field label={WORDS.how}>
          <Picker
            label={WORDS.how}
            value={draft.kind}
            options={RUSH_CONTACT_KINDS.map((kind) => ({
              value: kind,
              label: RUSH_CONTACT_KIND_LABELS[kind],
            }))}
            onChange={(kind) => setDraft({ ...draft, kind })}
          />
        </Field>
        <Field label={WORDS.when}>
          <DateField
            value={draft.day}
            min={shiftRushDayKey(today, -RUSH_CONTACT_LOOKBACK_DAYS)}
            max={today}
            onChange={(day) => setDraft({ ...draft, day })}
          />
        </Field>
        <Field label={WORDS.note}>
          <TextArea
            value={draft.note}
            maxLength={RUSH_CONTACT_NOTE_MAX}
            onChangeText={(note) => setDraft({ ...draft, note })}
          />
        </Field>
        <View style={styles.actions}>
          <Button variant="quiet" label={WORDS.cancel} onPress={onClose} />
          <Button variant="main" label={WORDS.logCommit} onPress={submit} />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  rowLabel: { ...text("meta"), color: color.textMuted },
  sheet: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  title: { ...text("title"), color: color.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  section: { ...text("label", "semibold"), color: color.textMuted },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: space[2],
  },
});
