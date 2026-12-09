import { selectDownloadUrl } from "@repo/hooks";

/**
 * Saves one Backwork file (`spec/behavior/backwork.md` § Storage): a fresh
 * signed link from `GET /v1/backwork/:id`, which forces a download, opened in
 * a new tab. Nothing in the new look shows a Backwork file inline.
 *
 * The tab is opened inside the press, before the fetch, so a popup blocker
 * lets it through; it is closed again if no link comes back. A new tab, not
 * this one, because a server from before the forced link, or a storage
 * error, answers with a page of its own, which would replace the one the
 * member is on. Resources' Backwork view and Frapp Intelligence's sources
 * (`ask-answer.tsx`) both save a file this way.
 *
 * Rejects when no link comes back, for the caller's own failure line.
 */
export async function saveBackworkFile(
  fetchResource: (id: string) => Promise<unknown>,
  id: string,
): Promise<void> {
  const tab = window.open("", "_blank");
  try {
    const url = selectDownloadUrl(await fetchResource(id));
    if (!url || !tab) throw new Error("No download URL returned.");
    tab.opener = null;
    tab.location.href = url;
  } catch (error) {
    tab?.close();
    throw error;
  }
}
