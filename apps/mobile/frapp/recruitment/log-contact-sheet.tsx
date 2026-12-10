import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { RushContactKind, RushPipelineCandidate } from "@repo/hooks";
import {
  RUSH_MORE_CONTACT_KINDS,
  RUSH_PROSPECT_WORDS as WORDS,
  RUSH_QUICK_CONTACT_KINDS,
} from "@repo/hooks/rush-prospect";
import {
  RUSH_CONTACT_KIND_OPTIONS,
  useRushContactDraft,
  useRushQuickContact,
} from "@repo/hooks/rush-prospect-pane";
import {
  RUSH_CONTACT_KIND_PAST,
  RUSH_CONTACT_NOTE_MAX,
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
  const [open, setOpen] = useState(false);
  const quick = useRushQuickContact({
    candidateId: candidate.id,
    viewerName,
    failed,
  });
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
  const { today, earliest, draft, setDraft, submit } = useRushContactDraft({
    candidate,
    viewerName,
    failed,
    onClose,
  });

  return (
    <Sheet
      open
      onClose={onClose}
      label={WORDS.logTitle(candidate.display_name)}
    >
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
            options={RUSH_CONTACT_KIND_OPTIONS}
            onChange={(kind) => setDraft({ ...draft, kind })}
          />
        </Field>
        <Field label={WORDS.when}>
          <DateField
            value={draft.day}
            min={earliest}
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
