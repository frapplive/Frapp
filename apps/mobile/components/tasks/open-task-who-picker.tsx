import { useEffect, useRef, useState } from "react";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import type { OpenTask } from "@repo/hooks";
import {
  TASK_AUDIENCE_COPY,
  openTaskWhoEdit,
  taskWhoOf,
  type OpenTaskWhoEdit,
  type TaskWho,
} from "@repo/validation";
import { WhoPickerSheet } from "@/components/tasks/who-picker-sheet";
import { useWhoDirectory } from "@/lib/tasks/use-who-directory";

/**
 * Who can claim a task up for grabs, changed in place (#6302): the Assign to
 * picker on the posting's current answer, over its screen or Activity's
 * card. A role, group, tier, the chapter or several people under "Someone
 * takes it" is who may claim it from now on; one person left picked hands it
 * to them, as Assign to someone does. The sheet is controlled, so ticks are
 * held here and the whole pick is handed to `onEdit` once it closes, however
 * it closed; the posting's own answer, unchanged, hands nothing. Mounted only
 * while it is open, and it opens as it mounts.
 */
export function OpenTaskWhoPicker({
  posting,
  onEdit,
  onClosed,
}: {
  posting: OpenTask;
  onEdit: (edit: OpenTaskWhoEdit) => void;
  onClosed: () => void;
}) {
  const ref = useRef<BottomSheetModal>(null);
  const read = useWhoDirectory();
  const [draft, setDraft] = useState<TaskWho | null>(() => taskWhoOf(posting));
  // Read on dismiss, which can follow a tick before the next render.
  const draftRef = useRef(draft);
  useEffect(() => {
    ref.current?.present();
  }, []);
  return (
    <WhoPickerSheet
      ref={ref}
      title={TASK_AUDIENCE_COPY.whoCanClaim}
      value={draft}
      onChange={(next) => {
        draftRef.current = next;
        setDraft(next);
      }}
      directory={read.directory}
      people={read.people}
      sets={read.sets}
      onDismiss={() => {
        const edit = openTaskWhoEdit(posting, draftRef.current);
        onClosed();
        if (edit) onEdit(edit);
      }}
    />
  );
}
