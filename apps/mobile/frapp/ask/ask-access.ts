import { useCallback } from "react";
import { useAskStatus } from "@repo/hooks";
import type { AskAccess } from "@repo/validation";
import { useAiSurfaces } from "@/lib/ai/availability";
import { useAuthSession } from "@/lib/auth-session";
import { useRolePreview } from "@/lib/role-preview-store";

/**
 * Who has Frapp Intelligence on the phone's new Ask page (3E5, #7366), and
 * the words typed in its field. Web's `frapp/ask/ask-host.tsx` mirrored.
 *
 * **Who has it** is the server's answer, read the way both apps read it
 * (`useAiSurfaces`): the server has AI, the president has it on, and the
 * member holds `ai:use`. A council has none yet (#5933). An officer viewing
 * the chapter as a role doesn't either, as on web: asking is a POST, which
 * the preview refuses (#7552).
 *
 * **The active thread** is held once above both trees, by
 * `AskConversationHost` (`lib/ask/ask-conversation.tsx`), so the open thread
 * stays across visits until the member starts a new thread or opens another.
 * `@Frapp` answers in a channel are kept as their own threads and shown
 * separately in that channel (#8548). This adds no second provider.
 */
export function useAskAccess(): AskAccess {
  const access = useMayAsk();
  // Read whether answers are being saved as soon as Ask is known, so the
  // saved line is in place when the page opens, not under the field after
  // the first question could already have gone.
  useAskStatus({ enabled: access === "yes" });
  return access;
}

/**
 * Who has Frapp Intelligence, without reading anything more: for a door to
 * Ask on another screen (an event's ⋯, #7997), which has no saved line to
 * show and so no reason to read Ask's status.
 */
export function useMayAsk(): AskAccess {
  const previewing = useRolePreview() !== null;
  const surfaces = useAiSurfaces().askAccess;
  return previewing ? "no" : surfaces;
}

/**
 * What is typed in the field, kept so it is still there after a member
 * follows a source away and comes back (web keeps it in its host). Kept per
 * account and chapter, as the conversation is, so nothing typed as one is
 * shown in another, and only while the app runs.
 */
const keptDrafts = new Map<string, string>();

export function useKeptAskDraft(): {
  keptDraft: () => string;
  keepDraft: (text: string) => void;
} {
  const { userId, chapterId } = useAuthSession();
  const scope = `${userId ?? ""}:${chapterId ?? ""}`;
  const keptDraft = useCallback(() => keptDrafts.get(scope) ?? "", [scope]);
  const keepDraft = useCallback(
    (text: string) => {
      if (text) keptDrafts.set(scope, text);
      else keptDrafts.delete(scope);
    },
    [scope],
  );
  return { keptDraft, keepDraft };
}
