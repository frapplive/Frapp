import { useHideSetup, useSetupRow, useSetupRowState } from "@repo/hooks";
import { SETUP_CHECKLIST_WORDS } from "@repo/validation";
import { type NoteSize } from "@repo/ui/phone/note";
import { SHELL_PATHS } from "../shell/places";
import { useInFront } from "../ui/in-front";
import type { MenuEntry } from "../ui/menu";
import { tellNoticeAs } from "../ui/toast";
import { PressedNote } from "../ui/notes";

const sayHide = tellNoticeAs("setup-row: line");

/** Hide first steps: the note's long press, and the page's dots. */
export function useHideSetupEntry(): Exclude<MenuEntry, "separator"> {
  const hide = useHideSetup(sayHide);
  return { label: SETUP_CHECKLIST_WORDS.hide, icon: "hide", onSelect: hide };
}

/**
 * The officer setup checklist as a note (#6563): how far along the chapter
 * is, and it opens the page. When it shows is `useSetupRow`'s, one rule with
 * web; `draw` is `null` when it doesn't.
 */
export function useFirstStepsNote(onOpenPath: (path: string) => void) {
  const row = useSetupRow({ inFront: useInFront() });
  const hide = useHideSetupEntry();
  return {
    state: useSetupRowState(),
    draw: row
      ? (size: NoteSize) => (
          <PressedNote
            key="first-steps"
            track="Setup"
            title={row.title}
            line={row.list.progress}
            symbol="task"
            size={size}
            menu={[hide]}
            onOpen={() => onOpenPath(SHELL_PATHS.setup)}
          />
        )
      : null,
  };
}
