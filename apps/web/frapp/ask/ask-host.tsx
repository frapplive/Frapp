"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { AskThreadsProvider, useActiveChapterId } from "@repo/hooks";
import type { ReadsState } from "@repo/hooks/first-try";
import { useAiSurfaces } from "@repo/hooks/use-ai-surfaces";
import type { AskAccess } from "@repo/validation";
import { useIsRolePreviewActive } from "@/lib/stores/role-preview-store";
import { useShellAccess } from "../shell/use-shell-access";
import { AskInChannelBridge } from "./ask-in-channel";

/**
 * Frapp Intelligence's host in the shell (3E4, #7365; #8548): who has it, and
 * the threads the member has open.
 *
 * It sits above every page, so a thread is where it was left whichever page
 * is beside it, and a question still being answered when the member opens
 * another thread keeps going. The threads are one chapter's: another starts
 * with none.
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
  /** Where those reads stand, for the chat list's place (`HomePlace`). */
  reads: ReadsState;
}

const AskHostContext = createContext<AskHostValue | null>(null);

/** The host, or null outside one (a page rendered on its own in a spec). */
export function useAskHost(): AskHostValue | null {
  return useContext(AskHostContext);
}

export function AskHost({ children }: { children: ReactNode }) {
  const council = useShellAccess().access.kind === "council";
  const { askAccess, askReads } = useAiSurfaces({ council });
  const previewing = useIsRolePreviewActive();
  const chapterId = useActiveChapterId();
  const access: AskAccess = previewing ? "no" : askAccess;
  const reads: ReadsState = previewing ? "in" : askReads;
  const value = useMemo(() => ({ access, reads }), [access, reads]);
  return (
    <AskThreadsProvider scope={chapterId}>
      <AskHostContext value={value}>
        {/* `@Frapp` in a channel (#7370): kept as threads too. */}
        <AskInChannelBridge access={access}>{children}</AskInChannelBridge>
      </AskHostContext>
    </AskThreadsProvider>
  );
}
