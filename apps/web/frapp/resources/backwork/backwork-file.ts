import { selectDownloadUrl } from "@repo/hooks";
import { openInTab } from "../../ui/open-in-tab";

/**
 * Saves one Backwork file (`spec/behavior/backwork.md` § Storage): a fresh
 * signed link from `GET /v1/backwork/:id`, which forces a download, opened in
 * a new tab. A file's menu and its viewer both save one this way.
 *
 * Rejects when no link comes back, for the caller's own failure line.
 */
export const saveBackworkFile = (
  fetchResource: (id: string) => Promise<unknown>,
  id: string,
): Promise<void> =>
  openInTab(async () => selectDownloadUrl(await fetchResource(id)));
