"use client";

import { useState, type ReactNode } from "react";
import type { TaskRowModel } from "@repo/hooks/task-page";
import { TASK_MENU_WORDS } from "@repo/hooks/task-row-menu";
import { localIsoDate } from "@repo/formatting";
import { Month } from "@repo/ui/web/month";
import { Popover } from "@repo/ui/web/popover";
import { taskPagePath } from "./task-paths";

/** The ⋯ the menu came from, or the card that was right-clicked. */
function openerOf(task: TaskRowModel): HTMLElement | null {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused !== document.body) {
    return focused;
  }
  return document.querySelector<HTMLElement>(
    `a[href="${taskPagePath(task.id)}"]`,
  );
}

/**
 * Due date's Pick a date: a month beside the button its menu came from,
 * where the day picked is saved at once, as Today and Tomorrow are. `ask`
 * is run once the menu has closed (`movesFocus`), with the focus back on
 * that button, and `picker` is drawn beside the menu's other dialogs.
 */
export function usePickDue(): {
  ask: (task: TaskRowModel) => void;
  picker: (onPick: (task: TaskRowModel, day: string) => void) => ReactNode;
} {
  const [asked, setAsked] = useState<{
    task: TaskRowModel;
    from: HTMLElement | null;
  } | null>(null);
  const close = () => setAsked(null);
  return {
    ask: (task) => setAsked({ task, from: openerOf(task) }),
    picker: (onPick) =>
      asked ? (
        <Popover
          track="task-menu: pick a date"
          open
          onOpenChange={(open) => (open ? null : close())}
          anchorElement={asked.from}
          width="content"
          label={TASK_MENU_WORDS.dueDate}
          padded={false}
          className="fr:gap-2 fr:p-3"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            asked.from?.focus({ preventScroll: true });
          }}
        >
          <Month
            value={asked.task.dueDay}
            today={localIsoDate(new Date())}
            onPick={(day) => {
              close();
              onPick(asked.task, day);
            }}
          />
        </Popover>
      ) : null,
  };
}
