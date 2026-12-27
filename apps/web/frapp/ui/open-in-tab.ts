import { desktopBridge } from "@/lib/desktop/bridge";

/**
 * Opens a file in a tab of its own once `link` answers its address. The tab is
 * opened inside the press, before the address is asked for, so a popup blocker
 * lets it through, and closes again if none comes. A new tab, not this one: a
 * server or storage error answers with a page of its own, which would replace
 * the one someone is on.
 *
 * The desktop app opens no tabs: it hands an address to the browser once it
 * has one, and an empty tab is refused.
 *
 * Rejects when nothing opened, for the caller's own failure line.
 */
export async function openInTab(link: () => Promise<string | null>) {
  if (desktopBridge()) {
    const url = await link();
    if (!url) throw new Error("Nothing opened.");
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  const tab = window.open("", "_blank");
  try {
    const url = await link();
    if (!url || !tab) throw new Error("Nothing opened.");
    tab.opener = null;
    tab.location.href = url;
  } catch (error) {
    tab?.close();
    throw error;
  }
}
