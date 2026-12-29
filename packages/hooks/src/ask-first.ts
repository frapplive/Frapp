import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BLOCK_FAILURE_BODY,
  UNBLOCK_CONFIRM_BODY,
  UNBLOCK_LABEL,
  UNNAMED_MEMBER,
  unblockConfirmTitle,
  unblockedLine,
  unblockFailedTitle,
} from "@repo/chat-core/block-copy";
import { refreshMaskedCopies } from "@repo/chat-core/blocks";
import { CHAT_MUTE_COPY } from "@repo/chat-core/chat-mute";
import { CHAT_TIMEOUT_COPY } from "@repo/chat-core/chat-timeout";
import { toastLine } from "@repo/validation";
import { errorCopy, failureLine } from "./error-copy";
import {
  actionFailure,
  type ActionFailure,
  type Tell,
} from "./use-failure-line";
import {
  useUnblockEverywhere,
  useUnblockMember,
  type BlockScope,
} from "./use-chat-safety";
import { useFrappClient } from "./use-frapp-client";
import { useLiftChatTimeout, useUnmuteMember } from "./use-chat-timeout";

/**
 * The last target a dialog was opened on, kept while it closes, so its
 * title doesn't change as it fades out. Both apps' moderation forms use it
 * (`moderation-dialogs.tsx` on web, `moderation-sheets.tsx` on the phone).
 */
export function useHeld<T>(target: T | null): T | null {
  const [held, setHeld] = useState(target);
  // By value: a caller may build the target afresh on every render.
  if (target !== null && JSON.stringify(target) !== JSON.stringify(held)) {
    setHeld(target);
  }
  return target ?? held;
}

/**
 * One quick undo asked first (Lift timeout, Unmute, Unblock; #7529): the
 * write, then the dialog closes, then a toast says what happened or why it
 * didn't. Each app draws its own dialog around `pending` and `confirm`, and
 * gives its own toasts (`tell`).
 */
export function useAskFirst({
  run,
  done,
  failed,
  failedBody,
  onClose,
  tell,
}: {
  run: () => Promise<unknown>;
  /** What the toast says once it went through. */
  done: string;
  /** The toast's title when it didn't. */
  failed: string;
  /** Why it didn't, when the error gives no reason. */
  failedBody?: string;
  onClose: () => void;
  tell: Tell;
}) {
  const [pending, setPending] = useState(false);
  return {
    pending,
    /** Closes unless the write is out. */
    cancel: () => {
      if (!pending) onClose();
    },
    confirm: () => {
      setPending(true);
      run().then(
        () => {
          setPending(false);
          onClose();
          tell(done);
        },
        (error: unknown) => {
          setPending(false);
          onClose();
          const why = errorCopy(error, failedBody ?? failed, {
            serverWritesForMembers: true,
          });
          tell(toastLine(failed, why), "failed");
        },
      );
    },
  };
}

/** Who an ask is about: a member by `users.id`, and their name. */
type AskTarget = { userId: string; name: string };

/** What an ask-first dialog says and does: `useAskFirst`'s words and write. */
export type AskFirstWords = {
  title: string;
  line?: string;
  commit: string;
  /** What it does can't be undone: the commit is drawn red. */
  danger?: boolean;
  done: string;
  failed: string;
  failedBody?: string;
  run: () => Promise<unknown>;
};

/** Lift a member's running timeout (#7529), against their `members.id`. */
export function useLiftTimeoutAsk(
  target: AskTarget | null,
  memberId: string | null,
): AskFirstWords {
  const lift = useLiftChatTimeout();
  const name = useHeld(target)?.name ?? "";
  return {
    title: CHAT_TIMEOUT_COPY.liftConfirmTitle(name),
    line: CHAT_TIMEOUT_COPY.liftConfirmBody,
    commit: CHAT_TIMEOUT_COPY.lift,
    done: CHAT_TIMEOUT_COPY.lifted(name),
    failed: CHAT_TIMEOUT_COPY.liftFailed,
    run: () => (memberId ? lift.mutateAsync({ memberId }) : Promise.resolve()),
  };
}

/** Unmute a member in one channel, or in all (`id: null`; #7529). */
export function useUnmuteAsk(
  target:
    | (AskTarget & { channel: { id: string | null; name: string | null } })
    | null,
  memberId: string | null,
): AskFirstWords {
  const unmute = useUnmuteMember();
  const shown = useHeld(target);
  const name = shown?.name ?? "";
  const channelName = shown?.channel.name ?? null;
  return {
    title: CHAT_MUTE_COPY.unmuteConfirmTitle(name, channelName),
    line: CHAT_MUTE_COPY.unmuteConfirmBody,
    commit: CHAT_MUTE_COPY.unmute(channelName),
    done: CHAT_MUTE_COPY.undone(name, channelName),
    failed: CHAT_MUTE_COPY.unmuteFailed,
    run: () =>
      memberId
        ? unmute.mutateAsync({
            memberId,
            channelId: target?.channel.id ?? null,
          })
        : Promise.resolve(),
  };
}

/**
 * Unblock a member in today's words; the messages a block hid come back
 * (`refreshMaskedCopies`), as Settings' Blocked members does. `between` ends
 * every block on them, not only the chapter's.
 */
export function useUnblockAsk(
  target: AskTarget | null,
  scope: BlockScope = "chapter",
): AskFirstWords {
  const here = useUnblockMember();
  const everywhere = useUnblockEverywhere();
  const unblock = scope === "between" ? everywhere : here;
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const name = useHeld(target)?.name || UNNAMED_MEMBER;
  return {
    title: unblockConfirmTitle(name),
    line: UNBLOCK_CONFIRM_BODY,
    commit: UNBLOCK_LABEL,
    done: unblockedLine(name),
    failed: unblockFailedTitle(name),
    failedBody: BLOCK_FAILURE_BODY,
    run: async () => {
      if (!target) return;
      await unblock.mutateAsync(target.userId);
      void refreshMaskedCopies(queryClient, client, target.userId);
    },
  };
}

/**
 * A moderation form's write (Time out, Mute, their undo inside the form):
 * on success the form closes and `say` gives `done`; on failure the form
 * stays open on the reason, in the server's words where it gave some.
 */
export function formWrite(
  onClose: () => void,
  setFailure: (failure: ActionFailure) => void,
  say: (line: string) => void,
) {
  return (work: Promise<unknown>, fallback: string, done: string) =>
    work.then(
      () => {
        onClose();
        say(done);
      },
      (error: unknown) =>
        setFailure(
          actionFailure(
            error,
            failureLine(error, fallback, { serverWritesForMembers: true }),
          ),
        ),
    );
}
