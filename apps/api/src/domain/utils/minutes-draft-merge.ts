import {
  MEETING_DATES_MAX_ITEMS,
  MEETING_LIST_MAX_ITEMS,
  MEETING_TABLED_MAX_ITEMS,
  MEETING_TEXT_MAX_LENGTH,
  agendaMatterKey,
  type MeetingContent,
} from '@repo/validation';

/** The list sections, and the most each one holds. */
const LIST_MAX = {
  decisions: MEETING_LIST_MAX_ITEMS,
  action_items: MEETING_LIST_MAX_ITEMS,
  tabled: MEETING_TABLED_MAX_ITEMS,
  dates: MEETING_DATES_MAX_ITEMS,
} as const;

/**
 * A draft put into minutes that may already hold words (#8011;
 * `spec/behavior/meetings.md` § Drafting). What someone wrote stays as they
 * wrote it, and the draft goes under it: a section of text after a blank
 * line, a list after its items, leaving out an item it already has. The
 * TL;DR is one line, so a written one stands alone.
 *
 * Only the sections the draft wrote are returned, as a save sends them.
 */
export function draftUnder(
  minutes: MeetingContent,
  draft: Partial<MeetingContent>,
): Partial<MeetingContent> {
  const merged = Object.entries(draft).map(([key, drafted]) => {
    if (typeof drafted === 'string') {
      const section = key as TextSection;
      return [section, textUnder(section, minutes[section], drafted)];
    }
    const section = key as ListSection;
    const written: { text: string }[] = minutes[section];
    const has = new Set(written.map((item) => agendaMatterKey(item.text)));
    const added = (drafted as { text: string }[]).filter(
      (item) => !has.has(agendaMatterKey(item.text)),
    );
    return [section, [...written, ...added].slice(0, LIST_MAX[section])];
  });
  return Object.fromEntries(merged) as Partial<MeetingContent>;
}

type ListSection = keyof typeof LIST_MAX;
type TextSection = Exclude<keyof MeetingContent, ListSection>;

function textUnder(
  section: TextSection,
  written: string,
  drafted: string,
): string {
  if (!written.trim()) return drafted;
  if (section === 'tldr' || !drafted.trim() || written.includes(drafted)) {
    return written;
  }
  const above = `${written.trimEnd()}\n\n`;
  const room = MEETING_TEXT_MAX_LENGTH - above.length;
  if (drafted.length <= room) return above + drafted;
  // Cut where a line ends, so it never stops in the middle of one.
  const end = drafted.lastIndexOf('\n', room);
  return end > 0 ? above + drafted.slice(0, end) : written;
}
