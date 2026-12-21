"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AskConversationProvider,
  useActiveChapterId,
  useAsk,
  useAskStatus,
} from "@repo/hooks";
import { useAiSurfaces } from "@repo/hooks/use-ai-surfaces";
import type { AskAccess } from "@repo/validation";
import { useIsRolePreviewActive } from "@/lib/stores/role-preview-store";
import { useShellAccess } from "../shell/use-shell-access";
import { AskInChannelBridge } from "./ask-in-channel";

/**
 * Frapp Intelligence's host in the new app (3E4, #7365; #8548): who has it,
 * and its active thread. Today's `AskHost` (`components/ask/ask-host.tsx`) does
 * the same for today's app.
 *
 * It sits in the shell, above every page, so the open thread stays across
 * visits to `/ask` until the member starts a new thread or opens another, and a
 * question still being answered when a member follows a source away keeps going
 * and is there when they come back. Each thread is one chapter's: it starts
 * over in another.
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
  /**
   * Words handed to the field from elsewhere (Find's "Ask Frapp
   * Intelligence about …", #7427): kept, and counted, so a page already
   * open puts them in its field as well as one that opens for them.
   */
  handDraft: (text: string) => void;
  /** The latest hand-off, by its count; null before the first. */
  handed: { text: string; count: number } | null;
  /**
   * The conversation is docked beside the page (#7997, Paul 2026-12-15:
   * "ask FRAP in a sidebar instead of going full screen"). The chat list row
   * and ⋯ menus open it; the panel's Full page opens `/ask` with the same
   * thread.
   */
  panel: boolean;
  setPanel: (open: boolean) => void;
  /** Switches Ask back to the thread view when All threads is open (#8548). */
  showChat: () => void;
  chatTick: number;
  /**
   * Starts a new thread unless a question is still being answered (#8548).
   * Held on the host so callers outside `AskHost` (isolated specs) stay safe.
   */
  startNewThread?: () => void;
}

const AskHostContext = createContext<AskHostValue | null>(null);

/** The host, or null outside one (a page rendered on its own in a spec). */
export function useAskHost(): AskHostValue | null {
  return useContext(AskHostContext);
}

function AskHostProvider({
  base,
  children,
}: {
  base: Omit<AskHostValue, "startNewThread">;
  children: ReactNode;
}) {
  const { threadWorking, reset } = useAsk();
  const startNewThread = useCallback(() => {
    if (!threadWorking) reset();
  }, [threadWorking, reset]);
  const value = useMemo(
    () => ({ ...base, startNewThread }),
    [base, startNewThread],
  );
  return <AskHostContext value={value}>{children}</AskHostContext>;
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
  const [handed, setHanded] = useState<AskHostValue["handed"]>(null);
  const handDraft = useCallback((text: string) => {
    draft.current = text;
    setHanded((last) => ({ text, count: (last?.count ?? 0) + 1 }));
  }, []);
  const [panel, setPanel] = useState(false);
  const [chatTick, setChatTick] = useState(0);
  const showChat = useCallback(() => setChatTick((n) => n + 1), []);
  const base = useMemo(
    () => ({
      access,
      keptDraft,
      keepDraft,
      handDraft,
      handed,
      panel,
      setPanel,
      showChat,
      chatTick,
    }),
    [
      access,
      keptDraft,
      keepDraft,
      handDraft,
      handed,
      panel,
      showChat,
      chatTick,
    ],
  );
  return (
    <AskConversationProvider scope={chapterId}>
      <AskHostProvider base={base}>
        {/* `@Frapp` in a channel (#7370): the same conversation. */}
        <AskInChannelBridge access={access}>{children}</AskInChannelBridge>
      </AskHostProvider>
    </AskConversationProvider>
  );
}
