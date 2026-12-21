"use client";

import type { DispatchChoice, DispatchChoices } from "@repo/chat-core/dispatch";
import type { SlashCommand } from "@repo/chat-core/integrations";
import { SLASH_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { MENU_ITEM_CLASS } from "../ui/menu";
import { FLOAT_ENTER_CLASS, FLOAT_SURFACE_CLASS } from "../ui/popover";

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
    <FloatingList
      id={id}
      label={SLASH_WORDS.list}
      rows={rows.map((command) => ({
        id: slashOptionId(id, command),
        label: `/${command.displayName ?? command.name}`,
        detail: command.description,
        pick: () => onPick(command),
      }))}
      current={current}
    />
  );
}

/**
 * The prospects a command named (#5985, `ifc-recruitment.md` § Name lookup):
 * `/rush vote Jake Smith` matching two opens them in the `/` list's place,
 * under its heading, each with what tells it apart, as Slack asks which
 * person a name meant. Picking one runs the same command for it; Escape
 * leaves the words and why it didn't run in the box. Same keys as the list.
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
    <FloatingList
      id={id}
      title={choices.title}
      rows={choices.options.map((choice, index) => ({
        id: slashChoiceId(id, index),
        label: choice.label,
        detail: choice.detail,
        pick: () => onPick(choice),
      }))}
      current={current}
    />
  );
}

export function slashChoiceId(listId: string, index: number): string {
  return `${listId}-choice-${index}`;
}

/** The list both draw over the field: a heading or a name, then its rows. */
function FloatingList({
  id,
  label,
  title,
  rows,
  current,
}: {
  id: string;
  label?: string;
  title?: string;
  rows: readonly {
    id: string;
    label: string;
    detail: string;
    pick: () => void;
  }[];
  current: number;
}) {
  const titleId = `${id}-title`;
  return (
    <div
      className={cn(
        FLOAT_SURFACE_CLASS,
        FLOAT_ENTER_CLASS,
        "fr:z-float fr:absolute fr:inset-x-0 fr:bottom-full fr:mb-2 fr:p-1.5",
      )}
    >
      {title ? (
        <p
          id={titleId}
          className="fr:m-0 fr:truncate fr:px-2.5 fr:pt-1 fr:pb-1.5 fr:text-meta fr:font-semibold fr:text-text-muted"
        >
          {title}
        </p>
      ) : null}
      <ul
        id={id}
        role="listbox"
        aria-label={label}
        aria-labelledby={title ? titleId : undefined}
        className="fr:m-0 fr:list-none fr:p-0"
      >
        {rows.map((row, index) => (
          <li key={row.id} role="none">
            <div
              id={row.id}
              role="option"
              aria-selected={index === current}
              data-highlighted={index === current ? "" : undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={row.pick}
              className={cn(MENU_ITEM_CLASS, "fr:text-text")}
            >
              <span className="fr:flex fr:min-w-0 fr:flex-col">
                <span className="fr:font-semibold">{row.label}</span>
                <span className="fr:truncate fr:text-meta fr:font-regular fr:text-text-muted">
                  {row.detail}
                </span>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function slashOptionId(listId: string, command: SlashCommand): string {
  return `${listId}-${command.name}`;
}
