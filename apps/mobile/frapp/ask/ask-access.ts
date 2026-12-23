import type { ReadsState } from "@repo/hooks/first-try";
import type { AskAccess } from "@repo/validation";
import { useAiSurfaces } from "@/lib/ai/availability";
import { useRolePreview } from "@/lib/role-preview-store";

/**
 * Who has Frapp Intelligence on the phone (3E5, #7366): the one answer every
 * way into it reads. Web's `frapp/ask/ask-host.tsx` mirrored.
 *
 * It is the server's answer, read the way both apps read it
 * (`useAiSurfaces`): the server has AI, the president has it on, and the
 * member holds `ai:use`. A council has none yet (#5933). An officer viewing
 * the chapter as a role doesn't either, as on web: asking is a POST, which
 * the preview refuses (#7552).
 */
export function useMayAsk(): AskAccess {
  const previewing = useRolePreview() !== null;
  const surfaces = useAiSurfaces().askAccess;
  return previewing ? "no" : surfaces;
}

/** Where the reads behind {@link useMayAsk} stand, for the chat list's place. */
export function useMayAskReads(): ReadsState {
  const previewing = useRolePreview() !== null;
  const reads = useAiSurfaces().askReads;
  return previewing ? "in" : reads;
}
