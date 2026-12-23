/**
 * What a What's new entry is and every rule for reading one: its places, its
 * version, when it opens by itself, and how it is written out. The entries are
 * `release-notes.ts`, whose top holds the writing rules.
 *
 * Scripts load this file as it is with Node, so it imports nothing.
 */
export type ReleaseNote = {
  /** The day its lines joined this list, as `YYYY-MM-DD`. */
  readonly date: string;
  /** One short line that names the batch. */
  readonly title: string;
  /** Lines true on the web and on the phone alike. */
  readonly changes: readonly string[];
  /** Lines only on the web dashboard. */
  readonly web?: readonly string[];
  /** Lines only in the phone app. */
  readonly phone?: readonly string[];
};

/** Where a line applies: both surfaces, or only one. */
export type ReleaseNotePlace = "everywhere" | "web" | "phone";

/**
 * Where each place's lines live in an entry (`key`) and the subheading they
 * show under (`label`), in the order every surface lists them. Lines true on
 * both come first with no subheading; Web and Mobile follow (Paul,
 * 2026-11-12: "just 2 subheadings"). The fold script and the deploy check
 * read the keys from here.
 */
export const RELEASE_NOTE_PLACES: readonly {
  readonly place: ReleaseNotePlace;
  readonly key: "changes" | "web" | "phone";
  readonly label: string | null;
}[] = Object.freeze([
  { place: "everywhere", key: "changes", label: null },
  { place: "web", key: "web", label: "Web" },
  { place: "phone", key: "phone", label: "Mobile" },
]);

export interface ReleaseNoteGroup {
  readonly place: ReleaseNotePlace;
  /** The subheading, or `null` for the lines true on both. */
  readonly label: string | null;
  readonly lines: readonly string[];
}

/**
 * An entry's lines by place, in {@link RELEASE_NOTE_PLACES} order, leaving
 * out empty places: the one grouping behind the web dialog and page, the
 * phone's sheet and screen, the public changelog, the dev log post and the
 * pasted text. The lines true on both have no subheading; Web and Mobile
 * do. An entry from before the split is one group with no subheading.
 * `only` keeps just those places (the store text skips web-only lines).
 */
export function releaseNoteGroups(
  note: ReleaseNote,
  only?: readonly ReleaseNotePlace[],
): ReleaseNoteGroup[] {
  return RELEASE_NOTE_PLACES.filter(
    ({ place }) => !only || only.includes(place),
  )
    .map(({ place, key, label }) => ({ place, label, lines: note[key] ?? [] }))
    .filter((group) => group.lines.length > 0);
}

/** Every line of an entry, whatever its place. */
export function releaseNoteLineCount(note: ReleaseNote): number {
  return RELEASE_NOTE_PLACES.reduce(
    (sum, { key }) => sum + (note[key]?.length ?? 0),
    0,
  );
}

/**
 * Which version of an entry a phone has shown: its date and how many lines it
 * had, as `date#lines`. Lines appended later (a second release the same day)
 * make a newer version; rewording one doesn't.
 */
// Pictographic emoji, the product's "no emojis in the UI" rule.
const EMOJI = /\p{Extended_Pictographic}/u;
// Leaks members should never read: issue/PR numbers, versions, Signet.
const INTERNALS = /#\d|\bv?\d+\.\d+\.\d+\b|signet|\bPR\b|\bOTA\b|\bAPI\b/i;
// Screen ids from spec/ (s05). Lowercase only, so "S10" is left alone. Feature
// codes have no fixed form here to match, and an F-number pattern would refuse
// real key names such as Shift+F10, so they stay a rule for the writer.
const SCREEN_ID = /\bs\d{2}\b/;

/**
 * What's wrong with one line (or a title) by the writing rules a machine can
 * check, or `null`. The one copy of those rules: this file's spec runs it on
 * every entry, and `scripts/release-notes-fold.mjs` on every waiting line, so
 * a bad line fails in the PR that adds it. frapp.live/changelog renders these,
 * and landing copy takes no em dashes (spec/ui/landing/README.md § Marketing
 * copy rules).
 */
export function releaseNoteLineProblem(line: string): string | null {
  if (line.trim() === "") return "is empty";
  if (/[\r\n]/.test(line.trim()))
    return "has more than one line; write one sentence";
  if (EMOJI.test(line)) return "has an emoji";
  if (INTERNALS.test(line))
    return "names an issue number, a version or an internal term";
  if (SCREEN_ID.test(line)) return "names a screen id";
  if (line.includes("\u2014")) return "has an em dash";
  return null;
}

export function releaseNoteVersion(note: ReleaseNote): string {
  return `${note.date}#${releaseNoteLineCount(note)}`;
}

export interface ReleaseNoteVersion {
  readonly date: string;
  readonly lines: number;
}

/** A stored {@link releaseNoteVersion}, read back. An unreadable count is 0. */
export function parseReleaseNoteVersion(version: string): ReleaseNoteVersion {
  const [date = "", lines = ""] = version.split("#");
  const count = Number.parseInt(lines, 10);
  return { date, lines: Number.isFinite(count) ? count : 0 };
}

/**
 * Whether `candidate` is news to someone who has seen `seen`: a later day, or
 * the same day with more lines.
 */
export function isNewerReleaseNoteVersion(
  candidate: ReleaseNoteVersion,
  seen: ReleaseNoteVersion,
): boolean {
  return (
    candidate.date > seen.date ||
    (candidate.date === seen.date && candidate.lines > seen.lines)
  );
}

/**
 * The shape of a stored {@link releaseNoteVersion}, for the API to refuse
 * anything else before it lands on the account.
 */
export const RELEASE_NOTE_VERSION_PATTERN = /^\d{4}-\d{2}-\d{2}#\d{1,4}$/;

/**
 * Whether another of the member's devices has already shown the newest entry
 * (#4043): `accountSeen` is the version the account records, or `null` when
 * none does yet, or `undefined` when it couldn't be read (offline). Only a
 * known version at or past the newest entry counts; anything else leaves the
 * device to its own marker, which is how it worked before.
 *
 * A device whose own {@link decideWhatsNew} would open the notes checks this
 * first: when it holds, the notes stay closed and the device's What's new
 * entry carries a mark until it is opened there.
 */
export function accountHasSeenNewest(
  notes: readonly ReleaseNote[],
  accountSeen: string | null | undefined,
): boolean {
  const newest = notes[0];
  if (!newest || typeof accountSeen !== "string") return false;
  return !isLaterReleaseNoteVersion(releaseNoteVersion(newest), accountSeen);
}

/**
 * Whether the stored version `candidate` is news to someone who has seen
 * `seen` (`null`: nothing yet), by {@link isNewerReleaseNoteVersion}. The one
 * forward-only test behind the account's version (the API), the web's marker,
 * and {@link accountHasSeenNewest}.
 */
export function isLaterReleaseNoteVersion(
  candidate: string,
  seen: string | null,
): boolean {
  return (
    seen === null ||
    isNewerReleaseNoteVersion(
      parseReleaseNoteVersion(candidate),
      parseReleaseNoteVersion(seen),
    )
  );
}

export interface WhatsNewDecision {
  /** The entries to show, newest first; empty shows nothing. */
  readonly show: readonly ReleaseNote[];
  /** The version to store as seen, or `null` to leave the marker alone. */
  readonly record: string | null;
}

/**
 * Whether What's new opens by itself, and with which entries: the one rule
 * behind the phone's sheet (`apps/mobile/lib/whats-new.ts`) and the web
 * dashboard's dialog (`apps/web/lib/whats-new.ts`). Each surface keeps its own
 * marker and says what `welcomeDue` and `existingInstall` mean there.
 *
 * `notes` is `RELEASE_NOTES` (newest first); dates are `YYYY-MM-DD`, so
 * they compare as strings. `seen` is a stored {@link releaseNoteVersion}, or
 * `null` when this device has no marker.
 *
 * - A marker at or past the newest entry shows nothing and records nothing.
 *   That covers a rollback too, to an earlier day or to a shorter version of
 *   the same day's entry.
 * - `welcomeDue` (a new member's welcome card owns this visit), or no marker
 *   on a device or account that wasn't here before the newest entry
 *   (`existingInstall` false), records the newest entry without showing it:
 *   old news to them.
 * - No marker but `existingInstall` shows the newest entry only; what they
 *   saw before is unknown.
 * - Otherwise it shows every entry newer than the marker, and that day's
 *   entry itself when lines were added to it since.
 */
export function decideWhatsNew(input: {
  notes: readonly ReleaseNote[];
  seen: string | null;
  welcomeDue: boolean;
  existingInstall: boolean;
}): WhatsNewDecision {
  const { notes, seen, welcomeDue, existingInstall } = input;
  const newest = notes[0];
  if (!newest) return { show: [], record: null };
  const newestVersion = releaseNoteVersion(newest);
  const marker = seen === null ? null : parseReleaseNoteVersion(seen);
  const versionOf = (note: ReleaseNote) => ({
    date: note.date,
    lines: releaseNoteLineCount(note),
  });
  if (
    marker !== null &&
    !isNewerReleaseNoteVersion(versionOf(newest), marker)
  ) {
    return { show: [], record: null };
  }
  if (welcomeDue || (marker === null && !existingInstall)) {
    return { show: [], record: newestVersion };
  }
  const show =
    marker === null
      ? [newest]
      : notes.filter((note) =>
          isNewerReleaseNoteVersion(versionOf(note), marker),
        );
  return { show, record: newestVersion };
}

/**
 * What a device remembers to tell which lines came with the update it is
 * running (Paul, 2026-11-16: on a big day of changes, see what is new since
 * your last update). `date` and `lines` are the newest entry as the last
 * bundle it ran had it; `fresh` holds the lines that bundle brought that the
 * one before it didn't have. It is per device, like the What's new marker,
 * and kept apart from it: the marker moves once the notes are read, while
 * these lines stay marked until the next update brings more.
 */
export interface ReleaseNoteSnapshot {
  readonly date: string;
  readonly lines: readonly string[];
  readonly fresh: readonly string[];
}

function releaseNoteLines(note: ReleaseNote): string[] {
  return releaseNoteGroups(note).flatMap((group) => group.lines);
}

/**
 * The snapshot after this bundle starts, given the one stored (`null`: none,
 * or unreadable). Only an update that carries news by
 * {@link isNewerReleaseNoteVersion} sets new fresh lines: every line of an
 * entry dated after the stored one, and the stored day's lines it didn't
 * have. A bundle with the same count on the same day (a reword) refreshes the
 * remembered lines and keeps the fresh ones, under their new words; an
 * update that rewords a line and adds others can't tell the reword from an
 * addition, so it marks the reworded line too; anything older (a rollback, or a
 * tab still on an earlier deploy) changes nothing, so going forward again
 * doesn't mark lines twice. A device with no snapshot marks nothing: it
 * can't know what its last update had.
 */
export function nextReleaseNoteSnapshot(
  notes: readonly ReleaseNote[],
  stored: ReleaseNoteSnapshot | null,
): ReleaseNoteSnapshot | null {
  const newest = notes[0];
  if (!newest) return stored;
  const lines = releaseNoteLines(newest);
  if (stored === null) return { date: newest.date, lines, fresh: [] };
  const current = { date: newest.date, lines: lines.length };
  const seen = { date: stored.date, lines: stored.lines.length };
  if (isNewerReleaseNoteVersion(current, seen)) {
    const had = new Set(stored.lines);
    const fresh = notes.flatMap((note) => {
      if (note.date > stored.date) return releaseNoteLines(note);
      if (note.date === stored.date)
        return releaseNoteLines(note).filter((line) => !had.has(line));
      return [];
    });
    return { date: newest.date, lines, fresh };
  }
  if (current.date === seen.date && current.lines === seen.lines) {
    // A reword: a fresh line keeps its mark under its new words. The
    // reworded lines are paired in order, which a reword of one line (the
    // usual case) always gets right.
    const now = new Set(lines);
    const had = new Set(stored.lines);
    const removed = stored.lines.filter((line) => !now.has(line));
    const added = lines.filter((line) => !had.has(line));
    const wasFresh = new Set(stored.fresh);
    const fresh = stored.fresh.filter((line) => now.has(line));
    removed.forEach((line, i) => {
      const reworded = added[i];
      if (wasFresh.has(line) && reworded !== undefined) fresh.push(reworded);
    });
    return { ...stored, lines, fresh };
  }
  return stored;
}

/** A stored snapshot read back, or `null` for anything that isn't one. */
export function parseReleaseNoteSnapshot(
  raw: string | null,
): ReleaseNoteSnapshot | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const { date, lines, fresh } = value as Record<string, unknown>;
    const strings = (list: unknown): list is string[] =>
      Array.isArray(list) && list.every((item) => typeof item === "string");
    if (typeof date !== "string" || !strings(lines) || !strings(fresh)) {
      return null;
    }
    return { date, lines, fresh };
  } catch {
    return null;
  }
}

/**
 * The lines of `note` to set apart as new with this update: the fresh ones,
 * but none when every line of the entry is fresh, because the whole entry is
 * then new and its date already says so. Setting all of it apart would mark
 * nothing.
 */
export function freshReleaseNoteLines(
  note: ReleaseNote,
  fresh: readonly string[],
): ReadonlySet<string> {
  if (fresh.length === 0) return new Set();
  const all = new Set(fresh);
  const lines = releaseNoteLines(note);
  const marked = lines.filter((line) => all.has(line));
  return marked.length === lines.length ? new Set() : new Set(marked);
}

/** The caption over an entry that sets lines apart, saying what bold means. */
export const FRESH_RELEASE_NOTE_CAPTION =
  "Lines in bold came with your latest update.";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/**
 * The zone an update's `date` is a day in: the team's, where members are. The
 * fold bot runs on CI's UTC clock, which dated a US evening's update tomorrow
 * (#6054), so it reads the day here instead, as does anything comparing a
 * moment with an entry's date.
 */
export const RELEASE_NOTE_TIME_ZONE = "America/New_York";

/** `at`'s calendar day in {@link RELEASE_NOTE_TIME_ZONE}, as `YYYY-MM-DD`. */
export function releaseNoteDay(at: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: RELEASE_NOTE_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(at)
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * `"2026-11-07"` → `"November 7, 2026"`. Written out per the product's date
 * rule (no "Nov 7"), and computed from the string itself so it reads the same
 * day in every time zone and on every JavaScript engine.
 */
export function formatReleaseNoteDate(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  if (!match || !month) return date;
  return `${month} ${Number(match[3])}, ${match[1]}`;
}

/**
 * A plain-text block for a text message or group chat: the title, then one
 * dash line per change, the Web and Mobile ones under their subheadings
 * ({@link releaseNoteGroups}; `only` keeps just those places, as
 * {@link releaseNoteStoreText} keeps the phone's).
 */
export function releaseNoteText(
  note: ReleaseNote,
  only?: readonly ReleaseNotePlace[],
): string {
  const groups = releaseNoteGroups(note, only).flatMap((group) => [
    "",
    ...(group.label ? [group.label] : []),
    ...group.lines.map((change) => `- ${change}`),
  ]);
  return [
    `What's new in Frapp (${formatReleaseNoteDate(note.date)})`,
    "",
    note.title,
    ...groups,
  ].join("\n");
}

/** The places a phone tester can see: the lines for both and the Mobile ones. */
const PHONE_PLACES: readonly ReleaseNotePlace[] = ["everywhere", "phone"];

/**
 * The block for TestFlight's "What to Test" and Play's release notes, which
 * only phone testers read: {@link releaseNoteText} without the web-only
 * lines. With `limit` (Play takes 500 characters), as many whole lines as
 * fit, in the order the block lists them.
 */
export function releaseNoteStoreText(
  note: ReleaseNote,
  limit?: number,
): string {
  const full = releaseNoteText(note, PHONE_PLACES);
  if (limit === undefined || full.length <= limit) return full;
  let short: ReleaseNote = { ...note, changes: [], web: [], phone: [] };
  for (const group of releaseNoteGroups(note, PHONE_PLACES)) {
    const key = group.place === "phone" ? "phone" : "changes";
    for (const line of group.lines) {
      const next = { ...short, [key]: [...(short[key] ?? []), line] };
      if (releaseNoteText(next, PHONE_PLACES).length > limit) {
        return releaseNoteText(short, PHONE_PLACES);
      }
      short = next;
    }
  }
  return releaseNoteText(short, PHONE_PLACES);
}
