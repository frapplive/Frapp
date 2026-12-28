import { useHideSetup, useSetupRow, useSetupRowState } from "@repo/hooks";
import { SETUP_CHECKLIST_WORDS } from "@repo/validation";
import { SHELL_PATHS } from "../shell/places";
import { useInFront } from "@repo/ui/phone/in-front";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { tellNoticeAs } from "@repo/ui/phone/toast";
import { PressedTask } from "@repo/ui/phone/task-card";

const sayHide = tellNoticeAs("setup-row: line");

/** Hide first steps: the card's long press, and the page's dots. */
export function useHideSetupEntry(): Exclude<MenuEntry, "separator"> {
  const hide = useHideSetup(sayHide);
  return { label: SETUP_CHECKLIST_WORDS.hide, icon: "hide", onSelect: hide };
}

/**
 * The officer setup checklist as a card (#6563): how far along the chapter
 * is, and it opens the page. When it shows is `useSetupRow`'s, one rule with
 * web; `card` is `null` when it doesn't.
 */
export function useFirstStepsCard(onOpenPath: (path: string) => void) {
  const row = useSetupRow({ inFront: useInFront() });
  const hide = useHideSetupEntry();
  return {
    state: useSetupRowState(),
    card: row ? (
      <PressedTask
        key="first-steps"
        track="Setup"
        title={row.title}
        line={row.list.progress}
        symbol="task"
        menu={[hide]}
        onOpen={() => onOpenPath(SHELL_PATHS.setup)}
      />
    ) : null,
  };
}
