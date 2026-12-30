/**
 * Naming a group conversation (#7220; R15Messages, "A group conversation":
 * "Name the conversation"), the rules web's dialog and the phone's sheet
 * share. The API is `PUT /v1/channels/{id}/name` (#7219,
 * `useNameGroupConversation`): any current member of the group, 1 to 100
 * characters after trimming, or `null` to go back to a conversation named
 * for its people.
 */
import { useState } from "react";
import { codeOf, responseStatusOf, statusOf } from "@repo/api-sdk";
import {
  CONVERSATION_MENU_WORDS,
  isUnnamedGroupDmName,
  SHARED_CLOSED_CODE,
} from "@repo/validation";
import { errorCopy, sentRefusalOf } from "./error-copy";
import { useNameGroupConversation } from "./use-chat";
import { useFieldFailure } from "./use-failure-line";

/** The API's limit, after trimming (`NameGroupConversationDto`). */
export const GROUP_CONVERSATION_NAME_MAX = 100;

/**
 * What the field opens with: the group's name, or empty for a group with
 * none, whose stored name is the server's own `group-dm-…`
 * (`isUnnamedGroupDmName`), which no screen shows.
 */
export function groupNameDraft(name: string | null | undefined): string {
  return !name || isUnnamedGroupDmName(name) ? "" : name;
}

/** Whether the group has a name of its own to offer "Remove name" for. */
export function groupHasOwnName(name: string | null | undefined): boolean {
  return groupNameDraft(name) !== "";
}

/**
 * Whether Save may send `draft`: `problem` is what is wrong with it, for
 * under the field (too long, or a name that reads as the server's own, which
 * the server would refuse), and `unmet` is why Save is greyed, that problem
 * or nothing new typed yet (empty, or the name it already has). `null` when
 * Save may send it.
 */
export function groupNameCheck(
  draft: string,
  current: string | null | undefined,
): { unmet: string | null; problem: string | null } {
  const name = draft.trim();
  const problem =
    name.length > GROUP_CONVERSATION_NAME_MAX
      ? CONVERSATION_MENU_WORDS.nameTooLong
      : name && isUnnamedGroupDmName(name)
        ? CONVERSATION_MENU_WORDS.nameReserved
        : null;
  if (problem) return { unmet: problem, problem };
  const unchanged = name.length === 0 || name === groupNameDraft(current);
  return {
    unmet: unchanged ? CONVERSATION_MENU_WORDS.nameNeeded : null,
    problem: null,
  };
}

/**
 * A refused rename, as a sentence. The API answers 400 for a name that reads
 * as its own `group-dm-…` and for a group everyone else left (archived), so
 * the name sent tells the two apart: {@link groupNameCheck} keeps the first
 * from being sent, leaving the second. Between chapters that one has a code.
 * 403, or 404 there, means the viewer left on another device. Everything else (offline, busy, a 5xx) goes through the shared map
 * ({@link errorCopy}).
 */
export function nameGroupConversationFailure(
  error: unknown,
  sent: string | null,
): string {
  if (codeOf(error) === SHARED_CLOSED_CODE) {
    return CONVERSATION_MENU_WORDS.nameArchived;
  }
  const refused = sentRefusalOf(error, "chat.shared_");
  if (refused) return refused;
  const status = statusOf(error) ?? responseStatusOf(error);
  if (status === 403 || status === 404) return CONVERSATION_MENU_WORDS.nameLeft;
  if (status === 400) {
    return sent !== null && isUnnamedGroupDmName(sent)
      ? CONVERSATION_MENU_WORDS.nameReserved
      : CONVERSATION_MENU_WORDS.nameArchived;
  }
  return errorCopy(error, CONVERSATION_MENU_WORDS.nameFailed);
}

/**
 * The rename form's state, for web's dialog and the phone's alike, so a tap
 * answers the same on both: the draft, opened by {@link groupNameDraft};
 * Save's check; a refusal in words, and a failure to try again, both cleared
 * as soon as the draft changes;
 * and which press is in flight, so only that button dims. `onDone` runs
 * when the server took the name (the dialog closes); the caches are already
 * written by then (`useNameGroupConversation`).
 */
export function useNameConversationForm({
  channelId,
  name,
  onDone,
}: {
  channelId: string;
  /** The group's stored name: `group-dm-…` when it has none. */
  name: string;
  onDone: () => void;
}) {
  const rename = useNameGroupConversation();
  const [draft, setDraftNow] = useState(() => groupNameDraft(name));
  const refused = useFieldFailure();
  // What the last press sent, for Try again.
  const [tried, setTried] = useState<string | null>(null);
  const [sending, setSending] = useState<"save" | "remove" | null>(null);
  const check = groupNameCheck(draft, name);

  const send = (next: string | null) => {
    if (rename.isPending || sending !== null) return;
    refused.clear();
    setTried(next);
    setSending(next === null ? "remove" : "save");
    rename.mutate(
      { id: channelId, name: next },
      {
        onSuccess: onDone,
        onError: (error) => {
          setSending(null);
          refused.say(
            error,
            nameGroupConversationFailure(error, next),
            CONVERSATION_MENU_WORDS.nameFailed,
          );
        },
      },
    );
  };

  return {
    draft,
    setDraft: (next: string) => {
      setDraftNow(next);
      refused.clear();
    },
    /** Why Save is greyed, or `null` when it may send. */
    unmet: check.unmet,
    /** The line under the field: what is wrong with the draft, or the refusal. */
    problem: check.problem ?? refused.error,
    /** What trying again can fix, for the error toast, and the try itself. */
    failure: refused.failure,
    retry: () => send(tried),
    sending,
    /** "Remove name" is offered: the group has a name of its own. */
    canRemove: groupHasOwnName(name),
    save: () => {
      if (!check.unmet) send(draft.trim());
    },
    remove: () => send(null),
  };
}
