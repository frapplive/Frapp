"use client";

import { useMemo } from "react";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  availableNewActions,
  NEW_ACTION_LABELS,
  SHELL_WORDS,
  WEB_NEW_ACTIONS,
  type NewActionKey,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { IconButton } from "@repo/ui/web/icon-button";
import { Menu } from "@repo/ui/web/menu";
import { usePrefetchPages } from "@repo/ui/web/page-move";
import type { SymbolName } from "@repo/ui/web/symbol";
import { NEW_MINUTES_PATH } from "../resources/resource-paths";
import { NEW_TASK_INTENT } from "../tasks/task-paths";
import { newIntentPath, PAGE_PATHS, PLACE_PATHS, profilePath } from "./pages";

/**
 * Where each of New's actions opens, with its symbol (R10New). Each opens
 * the form its page's own button opens, so there is one form per job: New
 * message, New event and New task (3A9, #7008), Upload, which Resources
 * opens over its top (3C13, #7305), Log hours, which your Profile's Hours
 * tab opens (3D7, #7439), and New minutes, which Resources opens over its
 * Minutes folder (#7713). The rest of the shared list belong to the phone
 * or to another row (`WEB_NEW_ACTIONS`).
 */
const ACTIONS: Partial<
  Record<NewActionKey, { href: string; icon: SymbolName }>
> = {
  newMinutes: { href: NEW_MINUTES_PATH, icon: "minutes" },
  newEvent: { href: newIntentPath(PLACE_PATHS.calendar), icon: "calendar" },
  newTask: {
    href: newIntentPath(PLACE_PATHS.calendar, NEW_TASK_INTENT),
    icon: "task",
  },
  message: { href: newIntentPath(PLACE_PATHS.messages), icon: "messages" },
  logHours: { href: newIntentPath(profilePath("service")), icon: "hours" },
  upload: { href: newIntentPath(PLACE_PATHS.resources), icon: "upload" },
};

/** A council's New event opens on its own Calendar (#8909). */
const COUNCIL_EVENT_NEW = newIntentPath(PAGE_PATHS.councilCalendar);

/**
 * What this member can start from the browser, in the shared order and behind
 * the one rule for who may use each (`availableNewActions`), which the phone's
 * + reads too. As this browser last saw them while the live answers are out,
 * like the sidebar's rows; the form each opens asks for itself.
 */
function useNewActions() {
  const { access } = useShellLook();
  return useMemo(() => {
    const council = access.kind === "council";
    const available = new Set(availableNewActions({ ...access, council }));
    return WEB_NEW_ACTIONS.flatMap((key) => {
      const action = ACTIONS[key];
      if (!action || !available.has(key)) return [];
      const href =
        council && key === "newEvent" ? COUNCIL_EVENT_NEW : action.href;
      return [{ key, icon: action.icon, href }];
    });
  }, [access]);
}

/**
 * New, with what this member can start in a menu under it (#9510), as Zoom,
 * Dropbox and ClickUp open theirs. It holds the same with Frapp Intelligence
 * or without (#8548). It isn't drawn for a member who can start nothing, as
 * More isn't when it would be empty.
 */
export function NewMenu({
  form,
  onNavigate,
}: {
  form: "full" | "rail";
  /** Opens a form by its address. */
  onNavigate: (path: string) => void;
}) {
  const actions = useNewActions();
  const prefetch = usePrefetchPages();
  if (actions.length === 0) return null;
  return (
    <Menu
      label={SHELL_WORDS.new}
      align="start"
      entries={actions.map(({ key, icon, href }) => ({
        label: NEW_ACTION_LABELS[key],
        icon,
        warms: href,
        // The form takes the focus, so it opens once the menu has let go.
        movesFocus: true,
        onSelect: () => onNavigate(href),
      }))}
      // The forms' pages are menu rows, not links, so the menu opening
      // fetches them, as More's does (#7607).
      onOpenChange={(opened) => {
        if (opened) prefetch(actions.map(({ href }) => href));
      }}
      trigger={
        form === "rail" ? (
          <IconButton symbol="plus" label={SHELL_WORDS.new} />
        ) : (
          <Button label={SHELL_WORDS.new} symbol="plus" variant="quiet" wide />
        )
      }
    />
  );
}
