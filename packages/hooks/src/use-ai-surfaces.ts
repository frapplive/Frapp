import { can, type AskAccess } from "@repo/validation";
import { useChatOnly } from "./chapter-gates";
import { onFirstTry, type ReadsState } from "./first-try";
import { useActStatus } from "./use-act";
import {
  aiAvailableFrom,
  askAccessFrom,
  useAiChapterSettings,
  useAiConsent,
} from "./use-ai";
import { useMyPermissions } from "./use-user";

/**
 * Which AI features this member can reach right now, one answer for web and
 * the phone (`spec/behavior/ai.md` § Consent; ADR-28).
 *
 * The first gate is the server's: with no AI provider configured every AI
 * route answers 404 `ai.not_available`, `useAiConsent` reads that as `null`,
 * and nothing AI is drawn anywhere in the app. Over it sit the president's
 * switches for the chapter and the member's own `ai:use`.
 *
 * Every value is `false` until its reads have answered: an entry point shows
 * only once the server has said yes, never on a guess, so nothing flashes in
 * and out on a slow read.
 */
export interface AiSurfaces {
  /** The server has AI at all. `undefined` while that is not yet known. */
  available: boolean | undefined;
  /** Frapp Intelligence: the chapter's switch is on and the member holds `ai:use`. */
  ask: boolean;
  /**
   * The same answer in three: `unknown` while a read behind it is in flight
   * or failed. A composer holds a message naming `@Frapp` on `unknown`, so a
   * question meant for Frapp is not posted while the app finds out (#4713).
   * Unlike `ready`, a failed read is not an answer here.
   */
  askAccess: AskAccess;
  /**
   * Where the reads behind `askAccess` stand, for what holds its place until
   * they answer (`home-places.ts`): `missing` when it is `unknown` and none
   * is out for the first time, so nothing waits on a read that failed.
   */
  askReads: ReadsState;
  /**
   * Catch me up (#3946): Ask is on, and the president has turned on channel
   * messages as a source.
   */
  catchUp: boolean;
  /** Minutes drafted from notes: the chapter's switch is on. */
  meetingNotes: boolean;
  /** Every read behind the answers above has settled, either way. */
  ready: boolean;
}

/**
 * What decides the answer that each app reads its own way. `council`: the
 * open tenant is known to be a council (ADR-27), which has no AI yet: every
 * `/v1/ai` chapter route refuses it (#5933), so it reads as a server without
 * AI and no surface is drawn. So does a chat only chapter (#8877): the server
 * refuses its questions, and each member's threads can still be deleted in
 * Settings.
 */
export interface AiSurfacesInput {
  council: boolean;
}

export function useAiSurfaces({ council }: AiSurfacesInput): AiSurfaces {
  const consent = useAiConsent();
  const chatOnly = useChatOnly();
  const available = council || chatOnly ? false : aiAvailableFrom(consent);
  const settings = useAiChapterSettings({ enabled: available === true });
  const permissionsQuery = useMyPermissions();
  const permissionsRead = Array.isArray(permissionsQuery.data?.permissions)
    ? permissionsQuery.data.permissions
    : undefined;
  const permissions = permissionsRead ?? [];
  const mayUse = available === true && can("ai:use", permissions);
  const askAccess = askAccessFrom({
    available,
    ask: settings.data?.ask,
    permissions: permissionsRead,
  });
  return {
    available,
    askAccess,
    askReads:
      askAccess !== "unknown"
        ? "in"
        : [consent, settings, permissionsQuery].some(onFirstTry)
          ? "coming"
          : "missing",
    ready:
      available === false ||
      consent.isError ||
      (available === true &&
        !settings.isPending &&
        !permissionsQuery.isPending),
    ask: mayUse && settings.data?.ask === true,
    catchUp:
      mayUse &&
      settings.data?.ask === true &&
      settings.data.chat_source === true,
    // Not `ai:use`: the draft routes check `meetings:record`, the chapter's
    // switch and the member's own yes, and both apps offer drafting on the
    // same terms.
    meetingNotes: available === true && settings.data?.meeting_notes === true,
  };
}

/**
 * Whether Ask asks for proposal cards (#718): Ask is on here and the member
 * holds `ai:act`. Both are already loaded, so a request typed the moment Ask
 * opens still comes back as a card. The server decides whether there is
 * anything this member can have done.
 */
export function useMayAct(input: AiSurfacesInput): boolean {
  const { ask } = useAiSurfaces(input);
  const permissionsQuery = useMyPermissions();
  return (
    ask &&
    Array.isArray(permissionsQuery.data?.permissions) &&
    can("ai:act", permissionsQuery.data.permissions)
  );
}

const NO_ACTIONS: readonly string[] = [];

/**
 * The things this member can ask Frapp to do (#718), or an empty list. It
 * picks the request shown among Ask's opening examples and nothing else:
 * whether a card is asked for is `useMayAct`. The server is asked only for a
 * member who holds `ai:act`, and only while `enabled` (Ask is open), so a
 * member without Ask never sends the request: the server would answer 403,
 * and every open would count as a denied request.
 */
export function useActActions(
  input: AiSurfacesInput & { enabled?: boolean },
): readonly string[] {
  const mayAct = useMayAct(input);
  const status = useActStatus({
    enabled: mayAct && (input.enabled ?? true),
  });
  return mayAct && Array.isArray(status.data) ? status.data : NO_ACTIONS;
}
