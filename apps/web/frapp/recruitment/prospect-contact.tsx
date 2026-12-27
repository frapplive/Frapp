"use client";

import { useState } from "react";
import type { RushContactKind, RushPipelineCandidate } from "@repo/hooks";
import {
  RUSH_MORE_CONTACT_KINDS,
  RUSH_PROSPECT_WORDS as WORDS,
  RUSH_QUICK_CONTACTS,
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
import { Button } from "../ui/button";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { Field, TextArea } from "../ui/field";
import { Menu, type MenuEntry } from "../ui/menu";
import { Picker } from "../ui/picker";
import { S } from "../ui/symbol";
import { failed } from "./failed";
import { KIND_SYMBOLS } from "./prospect-history";

/**
 * Log a contact (`rush:add`): Texted, Called and Met log that
 * kind today with one press, as HubSpot's Log call and Pipedrive's quick
 * activity do; More holds the other kinds, and another day or a note in a
 * short dialog. The prospect's last contact shows it at once
 * (`useLogRushContact` patches the pipeline's prospect), and the thread
 * once its contacts are read again as the log settles; no toast says it
 * worked, only a refusal does.
 */
export function LogContact({
  candidate,
  viewerName,
}: {
  candidate: RushPipelineCandidate;
  viewerName: string | null;
}) {
  const [dialog, setDialog] = useState(false);
  const quick = useRushQuickContact({
    candidateId: candidate.id,
    viewerName,
    failed,
  });
  const more: MenuEntry[] = [
    ...RUSH_MORE_CONTACT_KINDS.map((kind) => ({
      label: RUSH_CONTACT_KIND_PAST[kind],
      icon: iconOf(kind),
      onSelect: () => quick(kind),
    })),
    "separator",
    {
      label: WORDS.anotherDay,
      icon: <S.addToCalendar />,
      onSelect: () => setDialog(true),
    },
  ];
  return (
    <div
      role="group"
      aria-label={WORDS.logContact}
      className="fr:flex fr:flex-wrap fr:items-center fr:gap-2"
    >
      {RUSH_QUICK_CONTACTS.map(({ kind, label }) => (
        <Button
          key={kind}
          track={`prospect: ${label.toLowerCase()}`}
          onClick={() => quick(kind)}
        >
          {label}
        </Button>
      ))}
      <Menu
        label={WORDS.moreKinds}
        align="start"
        entries={more}
        trigger={<Button>{WORDS.moreKinds}</Button>}
      />
      {dialog ? (
        <LogContactDialog
          candidate={candidate}
          viewerName={viewerName}
          onClose={() => setDialog(false)}
        />
      ) : null}
    </div>
  );
}

const iconOf = (kind: RushContactKind) => {
  const Kind = KIND_SYMBOLS[kind];
  return <Kind aria-hidden="true" />;
};

/**
 * The longer way: which kind, which day (today back to 120 days), and a
 * note. Closing it keeps what was typed for this prospect;
 * logging drops it.
 */
function LogContactDialog({
  candidate,
  viewerName,
  onClose,
}: {
  candidate: RushPipelineCandidate;
  viewerName: string | null;
  onClose: () => void;
}) {
  const { today, earliest, draft, setDraft, submit } = useRushContactDraft({
    candidate,
    viewerName,
    failed,
    onClose,
  });

  return (
    <Dialog
      track="prospect-pane: log title"
      open
      onOpenChange={(open) => !open && onClose()}
      title={WORDS.logTitle(candidate.display_name)}
      actions={
        <>
          <Button size="small" onClick={onClose}>
            {WORDS.cancel}
          </Button>
          <Button size="small" variant="main" onClick={submit}>
            {WORDS.logCommit}
          </Button>
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        <Field label={WORDS.how}>
          <Picker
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
            onChange={(event) =>
              setDraft({ ...draft, note: event.target.value })
            }
          />
        </Field>
      </div>
    </Dialog>
  );
}
