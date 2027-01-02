import { confirmDropUploads } from "../backwork/session";
import type { SelectChapterOptions } from "../select-chapter";

/**
 * How a push tap's switch to its own chapter ended (#3805). `stayed` is their
 * own choice: it would have dropped files that aren't uploaded yet.
 */
export type PushChapterSwitch = "switched" | "stayed" | "refused" | "failed";

type SelectChapter = (
  chapterId: string,
  options?: SelectChapterOptions,
) => Promise<boolean>;

/**
 * Switches to the chapter a tapped push came from, as the chapter picker
 * does (`lib/select-chapter.ts`), and says how it ended.
 *
 * A switch that didn't take for any reason but a refusal is tried once more.
 * A warm tap's switch is the first request the app sends on resume, which is
 * when iOS's torn-down sockets kill a request (#3747, the receipt's retry), and
 * a second try also finishes a switch whose activate landed but whose session
 * refresh failed (the server already holds the new chapter then, so a retry is
 * safe and is what brings the token level with it). A refusal (403: they left
 * that chapter) can't change on a retry.
 */
export async function switchToPushChapter(
  selectChapter: SelectChapter,
  chapterId: string,
): Promise<PushChapterSwitch> {
  if (!(await confirmDropUploads("switch"))) return "stayed";
  for (let attempt = 0; attempt < 2; attempt++) {
    const outcome = { refused: false };
    const switched = await selectChapter(chapterId, {
      onRefused: () => {
        outcome.refused = true;
      },
    });
    if (switched) return "switched";
    if (outcome.refused) return "refused";
  }
  return "failed";
}
