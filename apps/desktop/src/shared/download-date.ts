/**
 * The date a downloaded chat photo's file is given (#7567).
 *
 * A browser can't set a downloaded file's modified time, so a photo saved
 * from Frapp's web app is dated the day it was saved. In the desktop app the
 * page says, just before it downloads a photo, when the photo was taken (its
 * own EXIF capture time, else when its message was sent), and the shell dates
 * the file from it once the download finishes, so Finder, Explorer and
 * photo apps that sort by file date put it where it belongs.
 *
 * Only a download the page named moments before is dated, by its exact
 * address; nothing else the shell downloads is touched. The page may be
 * compromised, so everything it sends is checked here: an https address,
 * a real date between 1970 and tomorrow. A date it gets wrong costs only a
 * file's modified time.
 */

/** How long a noted date waits for its download to start. */
export const DOWNLOAD_DATE_TTL_MS = 60_000;
/** At most this many waiting at once; the oldest goes first. */
const MAX_WAITING = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A noted download the main process will date, or `null` to ignore the call. */
export function parsePhotoDownloadDate(
  url: unknown,
  takenAt: unknown,
  now: number = Date.now(),
): { url: string; date: Date } | null {
  if (typeof url !== "string" || url.length > 8192) return null;
  if (typeof takenAt !== "string" || takenAt.length > 64) return null;
  let href: string;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return null;
    href = parsed.href;
  } catch {
    return null;
  }
  const date = new Date(takenAt);
  const time = date.getTime();
  if (Number.isNaN(time) || time < 0 || time > now + DAY_MS) return null;
  return { url: href, date };
}

/** The dates the page noted, each waiting for its download by address. */
export class DownloadDates {
  private readonly waiting = new Map<string, { date: Date; at: number }>();

  note(url: string, date: Date, now: number = Date.now()): void {
    this.waiting.delete(url);
    this.waiting.set(url, { date, at: now });
    while (this.waiting.size > MAX_WAITING) {
      const oldest = this.waiting.keys().next().value as string;
      this.waiting.delete(oldest);
    }
  }

  /**
   * The date for a download starting now, once; `null` when none waits.
   * Both sides are compared as the URL parser writes them, so Chromium's
   * escaping of the download's address still finds the page's note.
   */
  take(url: string, now: number = Date.now()): Date | null {
    const key = canonical(url);
    const noted = key === null ? undefined : this.waiting.get(key);
    if (!noted || key === null) return null;
    this.waiting.delete(key);
    return now - noted.at <= DOWNLOAD_DATE_TTL_MS ? noted.date : null;
  }
}

function canonical(url: string): string | null {
  try {
    return new URL(url).href;
  } catch {
    return null;
  }
}
