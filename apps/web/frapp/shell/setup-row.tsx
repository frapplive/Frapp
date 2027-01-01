"use client";

import { useHideSetup, useSetupRow, useSetupRowState } from "@repo/hooks";
import { SETUP_CHECKLIST_WORDS } from "@repo/validation";
import type { MenuEntry } from "@repo/ui/web/menu";
import { PressedTask } from "@repo/ui/web/task-card";
import { tellNoticeAs } from "@repo/ui/web/toast";
import { HomePlace } from "./home-place";
import { cn } from "../ui/cn";
import { PAGE_PATHS } from "./pages";
import { usePlacePathname } from "./use-address";
import { useRouter } from "@repo/ui/web/page-move";

const sayHide = tellNoticeAs("setup-row: line");

/** Hide first steps: the row's right click, and the page's dots. */
export function useHideSetupEntry(): MenuEntry {
  const hide = useHideSetup(sayHide);
  return {
    label: SETUP_CHECKLIST_WORDS.hide,
    icon: "hide",
    onSelect: hide,
  };
}

/**
 * The officer setup checklist over the sidebar's channels (#6563): the task
 * it is, as the phone's Chapter tab draws it, which opens its page. When it
 * shows is `useSetupRow`'s, one rule with the phone.
 */
export function SetupRow() {
  const router = useRouter();
  const open = usePlacePathname() === PAGE_PATHS.setup;
  const row = useSetupRow({ pageOpen: open });
  const hide = useHideSetupEntry();
  const state = useSetupRowState();
  if (!row) {
    return (
      <HomePlace part="setup" state={state}>
        {null}
      </HomePlace>
    );
  }
  return (
    <HomePlace part="setup" state={state}>
      {/* The ring round it stands outside the card, and the list cuts there. */}
      <div className={cn("fr:py-1", open && "fr:px-1")}>
        <PressedTask
          small
          track="Setup"
          title={row.title}
          line={row.list.progress}
          icon="task"
          current={open && "page"}
          menu={[hide]}
          onOpen={() => router.push(PAGE_PATHS.setup)}
        />
      </div>
    </HomePlace>
  );
}
