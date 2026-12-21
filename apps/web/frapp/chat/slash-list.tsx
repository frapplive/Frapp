"use client";

import type { DispatchChoice, DispatchChoices } from "@repo/chat-core/dispatch";
import type { SlashCommand } from "@repo/chat-core/integrations";
import { SLASH_WORDS } from "@repo/validation";
import { FloatList } from "./float-list";

/**
 * The `/` list (#7873, drawn 2026-12-14): typing `/` in a channel's own box
 * lists the commands this member may run here over the field, each with what
 * it does, as today's web palette lists them. It floats like the `@` list
 * (`mention-list.tsx`), with the same keys: the cursor stays in the field,
 * the arrows move, Enter or Tab writes the command and a space, Escape
 * closes it, and a click picks without taking the focus.
 */
export function SlashList({
  id,
  rows,
  current,
  onPick,
}: {
  id: string;
  rows: readonly SlashCommand[];
  current: number;
  onPick: (command: SlashCommand) => void;
}) {
  return (
    <FloatList
      id={id}
      label={SLASH_WORDS.list}
      rows={rows}
      current={current}
      rowId={(command) => slashOptionId(id, command)}
      onPick={onPick}
    >
      {(command) => (
        <RowBody
          label={`/${command.displayName ?? command.name}`}
          detail={command.description}
        />
      )}
    </FloatList>
  );
}

/**
 * The prospects a command named (#5985, `ifc-recruitment.md` § Name lookup):
 * `/rush vote Jake Smith` matching two opens them in the `/` list's place,
 * under its heading, each with what tells it apart, as Slack asks which
 * person a name meant. Picking one runs the same command for it; Escape
 * leaves the words in the box. Only Enter or a click picks: Tab closes it.
 */
export function SlashChoiceList({
  id,
  choices,
  current,
  onPick,
}: {
  id: string;
  choices: DispatchChoices;
  current: number;
  onPick: (choice: DispatchChoice) => void;
}) {
  return (
    <FloatList
      id={id}
      title={choices.title}
      rows={choices.options}
      current={current}
      rowId={(_, index) => slashChoiceId(id, index)}
      onPick={onPick}
    >
      {(choice) => <RowBody label={choice.label} detail={choice.detail} />}
    </FloatList>
  );
}

function RowBody({ label, detail }: { label: string; detail: string }) {
  return (
    <span className="fr:flex fr:min-w-0 fr:flex-col">
      <span className="fr:font-semibold">{label}</span>
      <span className="fr:truncate fr:text-meta fr:font-regular fr:text-text-muted">
        {detail}
      </span>
    </span>
  );
}

export function slashChoiceId(listId: string, index: number): string {
  return `${listId}-choice-${index}`;
}

export function slashOptionId(listId: string, command: SlashCommand): string {
  return `${listId}-${command.name}`;
}
