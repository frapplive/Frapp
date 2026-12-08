/**
 * Naming a group conversation (#7220; R15Messages, "A group conversation":
 * "Name the conversation"), the rules web's dialog and the phone's sheet
 * share. The API is `PUT /v1/channels/{id}/name` (#7219,
 * `useNameGroupConversation`): any current member of the group, 1 to 100
 * characters after trimming, or `null` to go back to a conversation named
 * for its people.
 */
import { responseStatusOf, statusOf } from "@repo/api-sdk";
import {
  CONVERSATION_MENU_WORDS,
  isUnnamedGroupDmName,
} from "@repo/validation";
import { errorCopy } from "./error-copy";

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
 * from being sent, leaving the second. 403 means the viewer left on another
 * device. Everything else (offline, busy, a 5xx) goes through the shared map
 * ({@link errorCopy}).
 */
export function nameGroupConversationFailure(
  error: unknown,
  sent: string | null,
): string {
  const status = statusOf(error) ?? responseStatusOf(error);
  if (status === 403) return CONVERSATION_MENU_WORDS.nameLeft;
  if (status === 400) {
    return sent !== null && isUnnamedGroupDmName(sent)
      ? CONVERSATION_MENU_WORDS.nameReserved
      : CONVERSATION_MENU_WORDS.nameArchived;
  }
  return errorCopy(error, CONVERSATION_MENU_WORDS.nameFailed);
}
