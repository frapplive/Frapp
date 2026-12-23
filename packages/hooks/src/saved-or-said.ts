import { failureLine } from "./error-copy";
import { CHAPTER_PROFILE_WORDS } from "./settings-chapter-profile";

/**
 * What a save on its own resolves to: `true` once it lands, or the failure
 * in plain words: `failed`, then why (`failureLine`). A settings field that
 * saves on its own (each app's `saved-field.tsx`) takes either.
 */
export async function savedOrSaid(
  send: () => Promise<unknown>,
  failed: string = CHAPTER_PROFILE_WORDS.saveFailed,
): Promise<true | string> {
  try {
    await send();
    return true;
  } catch (error) {
    return failureLine(error, failed);
  }
}
