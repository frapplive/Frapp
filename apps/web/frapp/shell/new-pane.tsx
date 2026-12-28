"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  availableNewActions,
  NEW_ACTION_LABELS,
  SHELL_WORDS,
  WEB_NEW_ACTIONS,
  type NewActionKey,
} from "@repo/validation";
import { NEW_MINUTES_PATH } from "../resources/resource-paths";
import { NEW_TASK_INTENT } from "../tasks/task-paths";
import { Pane, PaneBody } from "../ui/pane";
import { paneEscape } from "../ui/pane-escape";
import { PaneBack, PaneHeader } from "../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { Symbol, type SymbolName } from "@repo/ui/web/symbol";
import { newIntentPath, PAGE_PATHS, PLACE_PATHS, profilePath } from "./pages";
import { useShellAccess } from "./use-shell-access";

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
    icon: "done",
  },
  message: { href: newIntentPath(PLACE_PATHS.messages), icon: "messages" },
  logHours: { href: newIntentPath(profilePath("service")), icon: "hours" },
  upload: { href: newIntentPath(PLACE_PATHS.resources), icon: "upload" },
};

/** A council's New event opens on its own Calendar (#8909). */
const COUNCIL_EVENT_NEW = newIntentPath(PAGE_PATHS.councilCalendar);

/**
 * The actions this member can start from the browser, in the shared order
 * and behind the one rule for who may use each (`availableNewActions`),
 * which the phone's + reads too.
 */
function useNewActions(): NewActionKey[] {
  const { permissions, enabledModules, kind, chatOnly } =
    useShellAccess().access;
  const council = kind === "council";
  return useMemo(() => {
    const available = new Set(
      availableNewActions({
        permissions,
        enabledModules,
        council,
        chatOnly,
      }),
    );
    return WEB_NEW_ACTIONS.filter((key) => available.has(key) && ACTIONS[key]);
  }, [permissions, enabledModules, council, chatOnly]);
}

/**
 * New, beside the page (#8548; Paul, 2026-12-22: "make the new button go to
 * a sidebar view (full page is not right for this)"): what this member can
 * start, one row each. Every member has it, with Frapp Intelligence or not.
 * A pick goes to its form and closes the pane, so the form has the room.
 */
export function NewPane({
  back,
  onClose,
}: {
  /** In a window too narrow for both: back to the page, in place of close. */
  back: { to: string; onBack: () => void } | null;
  onClose: () => void;
}) {
  const council = useShellAccess().access.kind === "council";
  const actions = useNewActions();
  const pane = useRef<HTMLElement>(null);
  // Escape and the first Tab are the pane's from the moment it opens.
  useEffect(() => pane.current?.focus({ preventScroll: true }), []);
  return (
    <Pane
      ref={pane}
      width={back ? "fill" : "side"}
      tabIndex={-1}
      aria-label={SHELL_WORDS.new}
      className="fr:outline-none"
      onKeyDown={paneEscape(onClose)}
    >
      <PaneHeader
        compact
        title={SHELL_WORDS.new}
        lead={back ? <PaneBack {...back} /> : undefined}
        onClose={back ? undefined : onClose}
      />
      <PaneBody>
        <Group>
          {actions.length === 0 ? (
            <EmptyLine line={SHELL_WORDS.nothingToStart} />
          ) : (
            actions.map((key) => {
              const action = ACTIONS[key]!;
              const href =
                council && key === "newEvent" ? COUNCIL_EVENT_NEW : action.href;
              const icon = action.icon;
              return (
                <Row
                  key={key}
                  size="compact"
                  lead={
                    <Symbol
                      name={icon}
                      size="regular"
                      className="fr:text-text-muted"
                    />
                  }
                  title={NEW_ACTION_LABELS[key]}
                  track={NEW_ACTION_LABELS[key]}
                  href={href}
                  onFollow={onClose}
                />
              );
            })
          )}
        </Group>
      </PaneBody>
    </Pane>
  );
}
