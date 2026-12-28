"use client";

import {
  minutesSaveLine,
  type MinutesEditor,
} from "@repo/hooks/minutes-editor";
import { MINUTES_PAGE_EDITOR_COPY as C } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { usePaneHeaderFold } from "@repo/ui/web/pane-fold";
import { usePaneWidth } from "../ui/pane";
import { toast } from "@repo/ui/web/toast";

/**
 * A draft in its page's header: that it is one, when it last saved, and Post
 * minutes. On its meeting's page and on the minutes' own. With no room for
 * it, the first two are read out only.
 */
export function PostMinutes({
  editor,
  onPosted,
}: {
  editor: MinutesEditor;
  onPosted?: () => void;
}) {
  const saved = minutesSaveLine(editor);
  const fold = usePaneHeaderFold();
  const snug = usePaneWidth() === "side" || fold === "tight";
  return (
    <div className="fr:flex fr:items-center fr:gap-3">
      <span
        aria-live="polite"
        className={
          snug
            ? "fr:sr-only"
            : "fr:text-meta fr:whitespace-nowrap fr:text-text-muted"
        }
      >
        {[C.draftShort, saved].filter(Boolean).join(" · ")}
      </span>
      <Button
        label={snug ? C.postShort : editor.posting ? C.posting : C.post}
        variant="main"
        unmet={editor.meeting.event_id ? null : C.linkFirst}
        pending={editor.posting}
        says={snug ? C.post : undefined}
        track="post-minutes: post"
        onClick={async () => {
          if (!(await editor.post())) return;
          toast({ line: C.postedToast });
          onPosted?.();
        }}
      />
    </div>
  );
}
