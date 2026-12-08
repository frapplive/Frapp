"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import {
  AskConversationProvider,
  useActiveChapterId,
  useAskStatus,
} from "@repo/hooks";
import { useAiSurfaces } from "@repo/hooks/use-ai-surfaces";
import type { AskAccess } from "@repo/validation";
import { useIsRolePreviewActive } from "@/lib/stores/role-preview-store";
import { useShellAccess } from "../shell/use-shell-access";

/**
 * Frapp Intelligence's host in the new app (3E4, #7365): who has it, and its
 * one conversation. Today's `AskHost` (`components/ask/ask-host.tsx`) does
 * the same for today's app.
 *
 * It sits in the shell, above every page, so the thread is the same one on
 * every visit to `/ask`, and a question still being answered when a member
 * follows a source away keeps going and is there when they come back. The
 * conversation is one chapter's: it starts over in another.
 *
 * **Who has it** is the server's answer, read the way the phone reads it
 * (`useAiSurfaces`): the server has AI, the president has it on, and the
 * member holds `ai:use`. A council has none yet (#5933). An officer viewing
 * the chapter as a role doesn't either: asking is a POST, which the preview
 * refuses (#4504).
 */
export interface AskHostValue {
  /** `unknown` while the reads behind the answer are out, or one failed. */
  access: AskAccess;
  /**
   * What is typed in the field, kept here so it is still there after a
   * member follows a source and comes back. Kept outside state: the field
   * owns the value while it is up.
   */
  keptDraft: () => string;
  keepDraft: (text: string) => void;
}

const AskHostContext = createContext<AskHostValue | null>(null);

/** The host, or null outside one (a page rendered on its own in a spec). */
export function useAskHost(): AskHostValue | null {
  return useContext(AskHostContext);
}

export function AskHost({ children }: { children: ReactNode }) {
  const council = useShellAccess().access.kind === "council";
  const surfaces = useAiSurfaces({ council });
  const previewing = useIsRolePreviewActive();
  const chapterId = useActiveChapterId();
  const access: AskAccess = previewing ? "no" : surfaces.askAccess;
  // Read whether answers are being saved as soon as Ask is known, so the
  // saved line is in place when the page opens, not under the field after
  // the first question could already have gone.
  useAskStatus({ enabled: access === "yes" });
  const draft = useRef("");
  const keptDraft = useCallback(() => draft.current, []);
  const keepDraft = useCallback((text: string) => {
    draft.current = text;
  }, []);
  const value = useMemo(
    () => ({ access, keptDraft, keepDraft }),
    [access, keptDraft, keepDraft],
  );
  return (
    <AskConversationProvider scope={chapterId}>
      <AskHostContext value={value}>{children}</AskHostContext>
    </AskConversationProvider>
  );
}
