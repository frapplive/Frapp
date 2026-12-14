"use client";

import { ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import {
  EVENT_TYPES_WORDS as WORDS,
  useEventTypeForm,
  useEventTypesSettings,
  type EventType,
} from "@repo/hooks";
import { usePointWords } from "@repo/hooks/use-point-words";
import { CONTROL_WORDS, OFFLINE_WORD } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { EventDot, eventColorOf } from "../ui/chip";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { NumberField } from "../ui/number-field";
import { Group, Row } from "../ui/row";
import { Choice } from "../ui/segments";
import { EmptyLine, ErrorCard, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { ReadOnlyLine } from "./chapter-profile-field";
import { RowValue } from "./notifications-page";

/**
 * Settings › Chapter › Calendar › Events › Event types (3F8, #7450): the
 * chapter's kinds of event, each with the points and attendance an event
 * picking it starts with. A row opens the type's form; New type adds one;
 * the form's Delete asks first. Its colour is drawn, not picked: the server
 * gives each type its own (`color_key`).
 *
 * The phone's view is `apps/mobile/frapp/settings/event-types.tsx`: the same
 * list, form, words and order. The model is `@repo/hooks`'
 * `event-types-settings.ts`.
 */

/** The row on Calendar's Events tab: how many types, opening the list. */
export function EventTypesRow({ onOpen }: { onOpen: () => void }) {
  const { query, types } = useEventTypesSettings();
  return (
    <Row
      setting="event-types"
      title={WORDS.title}
      onOpen={onOpen}
      trailing={
        <>
          {query.data !== undefined ? (
            <RowValue>{WORDS.count(types.length)}</RowValue>
          ) : null}
          <ChevronRight
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-faint"
          />
        </>
      }
    />
  );
}

function tell(line: string) {
  toast({ line });
}

/** The list, opened as a view inside the window. */
export function EventTypesView() {
  const { query, types, canManage, full } = useEventTypesSettings();
  const { isOffline } = useNetwork();
  const words = usePointWords();
  // `null` closed, "new" for New type, else the type being edited.
  const [editing, setEditing] = useState<EventType | "new" | null>(null);

  if (query.isPending) {
    return (
      <Group>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Group>
    );
  }
  if (query.isError) {
    return (
      <ErrorCard
        title={WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        {WORDS.line(words)}
      </p>
      {canManage ? (
        <div>
          <Button
            onClick={() => setEditing("new")}
            unmet={full ? WORDS.full : isOffline ? OFFLINE_WORD : undefined}
          >
            <Plus aria-hidden="true" className="fr:size-icon-small" />
            {WORDS.newType}
          </Button>
        </div>
      ) : (
        // A role that can't change them reads them as facts.
        <ReadOnlyLine why={WORDS.cantChange} />
      )}
      {types.length === 0 ? (
        <EmptyLine>{WORDS.none}</EmptyLine>
      ) : (
        <Group>
          {types.map((type) => {
            const colour = eventColorOf(type.color_key);
            return (
              <Row
                key={type.id}
                lead={colour ? <EventDot type={colour} /> : undefined}
                title={type.name}
                meta={WORDS.describe(type, words)}
                onOpen={canManage ? () => setEditing(type) : undefined}
                trailing={
                  canManage ? (
                    <ChevronRight
                      aria-hidden="true"
                      className="fr:size-icon-small fr:text-text-faint"
                    />
                  ) : undefined
                }
              />
            );
          })}
        </Group>
      )}
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => (open ? undefined : setEditing(null))}
        title={editing === "new" ? WORDS.newType : WORDS.editType}
      >
        {editing !== null ? (
          <EventTypeForm
            key={editing === "new" ? "new" : editing.id}
            type={editing === "new" ? null : editing}
            types={types}
            onClose={() => setEditing(null)}
          />
        ) : null}
      </Dialog>
    </div>
  );
}

const ATTENDANCE = [
  { value: "optional", label: WORDS.optional },
  { value: "required", label: WORDS.required },
] as const;

function EventTypeForm({
  type,
  types,
  onClose,
}: {
  type: EventType | null;
  types: readonly EventType[];
  onClose: () => void;
}) {
  const { isOffline } = useNetwork();
  const words = usePointWords();
  const form = useEventTypeForm({ type, types, tell });
  const [confirming, setConfirming] = useState(false);
  const unmet = isOffline ? OFFLINE_WORD : form.unmet;

  if (confirming && type) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-4">
        <p className="fr:m-0 fr:text-body fr:text-text">
          {WORDS.deleteTitle(type.name)}
        </p>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {WORDS.deleteLine(words)}
        </p>
        <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
          <Button variant="quiet" onClick={() => setConfirming(false)}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="danger"
            pending={form.deleting}
            unmet={isOffline ? OFFLINE_WORD : undefined}
            onClick={() =>
              void form.remove().then((done) => {
                if (done) onClose();
              })
            }
          >
            {WORDS.deleteConfirm}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (unmet || form.saving) return;
        void form.save().then((done) => {
          if (done) onClose();
        });
      }}
    >
      <Field label={WORDS.name}>
        <TextField
          size="base"
          value={form.draft.name}
          maxLength={form.nameMax}
          autoFocus
          onChange={(event) => form.set({ name: event.target.value })}
        />
      </Field>
      <Field label={WORDS.points(words)}>
        <NumberField
          value={form.draft.points}
          onChange={(points) => form.set({ points })}
        />
      </Field>
      <div className="fr:flex fr:flex-col fr:gap-1.5">
        <span className="fr:text-label fr:text-text-muted">
          {WORDS.attendance}
        </span>
        <Choice<"optional" | "required">
          label={WORDS.attendance}
          value={form.draft.required ? "required" : "optional"}
          onChange={(next) => form.set({ required: next === "required" })}
          options={ATTENDANCE}
        />
      </div>
      <div className="fr:flex fr:items-center fr:gap-2">
        {type ? (
          <Button variant="quiet" onClick={() => setConfirming(true)}>
            {WORDS.delete}
          </Button>
        ) : null}
        <span className="fr:flex-1" />
        <Button variant="quiet" onClick={onClose}>
          {CONTROL_WORDS.cancel}
        </Button>
        <Button
          type="submit"
          variant="main"
          unmet={unmet ?? undefined}
          pending={form.saving}
        >
          {type ? WORDS.save : WORDS.add}
        </Button>
      </div>
    </form>
  );
}
