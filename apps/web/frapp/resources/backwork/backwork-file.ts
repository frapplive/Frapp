import { selectDownloadUrl } from "@repo/hooks";
import { openInTab } from "../../ui/open-in-tab";

/**
 * Saves one Backwork file (`spec/behavior/backwork.md` § Storage): a fresh
 * signed link from `GET /v1/backwork/:id`, which forces a download, opened in
 * a new tab. Nothing in the new look shows a Backwork file inline. Resources'
 * Backwork view and Frapp Intelligence's sources (`ask-answer.tsx`) both save
 * a file this way.
 *
 * Rejects when no link comes back, for the caller's own failure line.
 */
export const saveBackworkFile = (
  fetchResource: (id: string) => Promise<unknown>,
  id: string,
): Promise<void> =>
  openInTab(async () => selectDownloadUrl(await fetchResource(id)));
