"use client";

import Link from "next/link";
import {
  Calendar,
  CircleCheck,
  Clock,
  NotebookText,
  Send,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { useMemo } from "react";
import {
  availableNewActions,
  NEW_ACTION_LABELS,
  MINUTES_TYPE_PARAM_VALUE,
  WEB_ADDRESS_PARAMS,
  WEB_NEW_ACTIONS,
  type NewActionKey,
} from "@repo/validation";
import { newIntentPath, PLACE_PATHS, profilePath } from "../shell/pages";
import { NEW_TASK_INTENT } from "../tasks/task-paths";
import { useShellAccess } from "../shell/use-shell-access";
import { Button } from "../ui/button";

/**
 * Where each of New's actions opens, with its symbol (R10New, R11Start).
 * Each opens the form its page's own button opens, by the address today's
 * New uses (`components/ask/new-actions.tsx`), so there is one form per job.
 * Until a page's stage builds its form, an address carrying `new` is served
 * by today's app (`LEGACY_ADDRESS_PARAMS` in `preview.js`): New message
 * stays in the new app, and so do New event and New task (3A9, #7008) and
 * Upload, which Resources opens over its top (3C13, #7305), and Log hours,
 * which your Profile's Hours tab opens (3D7, #7439); minutes open today's
 * form (`LEGACY_ADDRESS_VALUES` keeps `new=minutes` there). The rest of the shared list belong to the phone or to another
 * row (`WEB_NEW_ACTIONS`).
 */
const ACTIONS: Partial<
  Record<NewActionKey, { href: string; icon: LucideIcon }>
> = {
  // Minutes are filed in Resources: its add menu holds New minutes.
  newMinutes: {
    href: newIntentPath(
      `${PLACE_PATHS.resources}?${WEB_ADDRESS_PARAMS.documents.type}=${MINUTES_TYPE_PARAM_VALUE}`,
      "minutes",
    ),
    icon: NotebookText,
  },
  newEvent: { href: newIntentPath(PLACE_PATHS.calendar), icon: Calendar },
  // Calendar's New task (3A9, #7008).
  newTask: { href: newIntentPath(PLACE_PATHS.calendar, NEW_TASK_INTENT), icon: CircleCheck },
  message: { href: newIntentPath(PLACE_PATHS.messages), icon: Send },
  // Your Profile's Hours tab holds the form (3D7, #7439).
  logHours: { href: newIntentPath(profilePath("service")), icon: Clock },
  upload: { href: newIntentPath(PLACE_PATHS.resources), icon: Upload },
};

/**
 * The actions this member can start from the browser, in the shared order
 * and behind the one rule for who may use each (`availableNewActions`),
 * which the phone's + reads too.
 */
export function useNewActions(): NewActionKey[] {
  const { permissions, enabledModules, kind } = useShellAccess().access;
  const council = kind === "council";
  return useMemo(() => {
    const available = new Set(
      availableNewActions({ permissions, enabledModules, council }),
    );
    return WEB_NEW_ACTIONS.filter((key) => available.has(key) && ACTIONS[key]);
  }, [permissions, enabledModules, council]);
}

/**
 * What New starts, as a row of quiet buttons under the field (R11Start), or
 * the page itself for a member without Frapp Intelligence (R15Ask). Each is
 * led by its place's symbol. A member whose role starts none of them gets
 * nothing, not an empty row.
 */
export function NewActions() {
  const actions = useNewActions();
  if (actions.length === 0) return null;
  return (
    <ul
      aria-label="Start something new"
      className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:justify-center fr:gap-2 fr:p-0"
    >
      {actions.map((key) => {
        const action = ACTIONS[key];
        if (!action) return null;
        const Icon = action.icon;
        return (
          <li key={key}>
            <Button asChild size="small">
              <Link href={action.href}>
                <Icon aria-hidden="true" className="fr:size-icon-small" />
                {NEW_ACTION_LABELS[key]}
              </Link>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
