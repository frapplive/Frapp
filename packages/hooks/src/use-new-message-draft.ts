import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useSyncExternalStore,
} from "react";
import {
  hasNewMessageDraft,
  keepNewMessageDraft,
  NO_DRAFT,
  readNewMessageDraft,
  subscribeNewMessageDrafts,
  type NewMessageDraft,
} from "@repo/chat-core/first-message";

/**
 * The message being written in New message. It lives in the kept drafts and
 * nowhere else, since what else puts someone in To can stand over New message.
 *
 * Until it is known whose it is (`owner` is `null`) it is held here: one kept
 * under nobody would be the next member's to find. What was written by then
 * becomes theirs, and with nothing written, what they kept comes back.
 */
export function useNewMessageDraft(
  owner: string | null,
  chapterId: string | null,
): {
  draft: NewMessageDraft;
  change: (update: (draft: NewMessageDraft) => NewMessageDraft) => void;
  /** Draws it as it is from now on: its message has gone, and so does this. */
  freeze: (draft: NewMessageDraft) => void;
} {
  const [, redraw] = useReducer((drawn: number) => drawn + 1, 0);
  /** What was written before it was known whose it is. */
  const unowned = useRef<NewMessageDraft | null>(null);
  const gone = useRef<NewMessageDraft | null>(null);
  const draft = useSyncExternalStore(
    subscribeNewMessageDrafts,
    () =>
      gone.current ??
      unowned.current ??
      (owner === null ? NO_DRAFT : readNewMessageDraft(owner, chapterId)),
    () => NO_DRAFT,
  );

  useEffect(() => {
    if (owner === null || unowned.current === null) return;
    const written = unowned.current;
    unowned.current = null;
    keepNewMessageDraft(owner, chapterId, written);
  }, [owner, chapterId]);

  const change = useCallback(
    (update: (draft: NewMessageDraft) => NewMessageDraft) => {
      if (gone.current) return;
      if (owner === null) {
        const next = update(unowned.current ?? NO_DRAFT);
        const empty = next.to.length === 0 && next.text === "";
        unowned.current = empty ? null : next;
        return redraw();
      }
      const now = readNewMessageDraft(owner, chapterId);
      const next = update(now);
      if (next !== now) keepNewMessageDraft(owner, chapterId, next);
    },
    [owner, chapterId],
  );
  const freeze = useCallback((draft: NewMessageDraft) => {
    gone.current = draft;
  }, []);
  return { draft, change, freeze };
}

/** Whether a new message was left unsent, so the pencil says one is kept. */
export function useNewMessageDraftKept(
  viewerId: string | null,
  chapterId: string | null,
): boolean {
  return useSyncExternalStore(
    subscribeNewMessageDrafts,
    () => hasNewMessageDraft(viewerId, chapterId),
    () => false,
  );
}
