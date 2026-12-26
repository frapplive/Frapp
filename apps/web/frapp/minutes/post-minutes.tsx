"use client";

import {
  minutesSaveLine,
  type MinutesEditor,
} from "@repo/hooks/minutes-editor";
import { MINUTES_PAGE_EDITOR_COPY as C } from "@repo/validation";
import { Button } from "../ui/button";
import { toast } from "../ui/toast";

/**
 * A draft in its page's header: that it is one, when it last saved, and Post
 * minutes. On its meeting's page and on the minutes' own.
 */
export function PostMinutes({
  editor,
  onPosted,
}: {
  editor: MinutesEditor;
  onPosted?: () => void;
}) {
  const saved = minutesSaveLine(editor);
  return (
    <div className="fr:flex fr:items-center fr:gap-3">
      <span
        aria-live="polite"
        className="fr:text-meta fr:whitespace-nowrap fr:text-text-muted"
      >
        {[C.draftShort, saved].filter(Boolean).join(" · ")}
      </span>
      <Button
        variant="main"
        unmet={editor.meeting.event_id ? null : C.linkFirst}
        pending={editor.posting}
        onClick={async () => {
          if (!(await editor.post())) return;
          toast({ line: C.postedToast });
          onPosted?.();
        }}
      >
        {editor.posting ? C.posting : C.post}
      </Button>
    </div>
  );
}
