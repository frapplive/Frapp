import { useEffect, useRef } from "react";
import {
  draftWithWords,
  receiveStagedWords,
} from "@repo/chat-core/staged-words";

/**
 * A link sent to this conversation from a Frapp Intelligence answer (#8555,
 * Send in chat): it goes after whatever is written in the box. `ready` is
 * when the box can take it: the saved draft is in it, and it is the
 * conversation on screen. Where the member can't post, `refuse` says so.
 */
export function useStagedWords(
  channelId: string,
  ready: boolean,
  box: {
    canPost: boolean;
    /** What the box holds now. */
    draft: () => string;
    setDraft: (draft: string) => void;
    refuse: () => void;
  },
): void {
  const now = useRef(box);
  useEffect(() => {
    now.current = box;
  });
  useEffect(() => {
    if (!ready) return;
    return receiveStagedWords(channelId, (words) => {
      const { canPost, draft, setDraft, refuse } = now.current;
      if (canPost) setDraft(draftWithWords(draft(), words));
      else refuse();
    });
  }, [channelId, ready]);
}
