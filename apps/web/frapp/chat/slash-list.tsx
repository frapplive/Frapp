"use client";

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
    <ul
      id={id}
      role="listbox"
      aria-label={SLASH_WORDS.list}
      className={cn(
        FLOAT_SURFACE_CLASS,
        FLOAT_ENTER_CLASS,
        "fr:z-float fr:absolute fr:inset-x-0 fr:bottom-full fr:mb-2 fr:m-0 fr:list-none fr:p-1.5",
      )}
    >
      {rows.map((command, index) => (
        <li key={command.name} role="none">
          <div
            id={slashOptionId(id, command)}
            role="option"
            aria-selected={index === current}
            data-highlighted={index === current ? "" : undefined}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPick(command)}
            className={cn(MENU_ITEM_CLASS, "fr:text-text")}
          >
            <span className="fr:flex fr:min-w-0 fr:flex-col">
              <span className="fr:font-semibold">
                /{command.displayName ?? command.name}
              </span>
              <span className="fr:truncate fr:text-meta fr:font-regular fr:text-text-muted">
                {command.description}
              </span>
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function slashOptionId(listId: string, command: SlashCommand): string {
  return `${listId}-${command.name}`;
}
