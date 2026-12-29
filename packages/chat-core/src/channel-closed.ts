import {
  ARCHIVED_CHANNEL_LINE,
  BETWEEN_WORDS,
  COMPOSER_WORDS,
  isBetweenChapters,
} from "@repo/validation";

/** In place of the composer in `#chapter-audit`, where only Frapp posts (#3909). */
export const AUDIT_LOG_COMPOSER_NOTE = "Only Frapp posts here.";

/**
 * What stands in the composer's place where the member can't post, in a
 * conversation and in its threads, on web and on the phone. Archived comes
 * first: nobody can post there, whatever their roles (#2199). Between chapters
 * only a council's announcements are closed, to its chapters. Past the audit
 * log, every refusal is a who-can-post list that leaves the member out.
 */
export const channelClosedLine = (channel: {
  archived_at?: string | null;
  is_audit_log?: boolean | null;
  type?: string | null;
}): string =>
  channel.archived_at
    ? ARCHIVED_CHANNEL_LINE
    : channel.is_audit_log
      ? AUDIT_LOG_COMPOSER_NOTE
      : isBetweenChapters(channel)
        ? BETWEEN_WORDS.onlyCouncil
        : COMPOSER_WORDS.readOnly;
