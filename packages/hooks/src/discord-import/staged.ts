/**
 * What the Discord import wizard staged from a connected server's scan or an
 * uploaded export, before the import starts: its channels and roles, and the
 * upload's file counts.
 */

/** The two ways in: Frapp's bot reads the server, or an uploaded export. */
export type ImportSource = "bot" | "upload";

export interface StagedChannel {
  channelId: string;
  channelName: string;
  category: string | null;
  /**
   * Bot path only: whether the bot can read it (false = can only be skipped),
   * whether it was private in Discord (some member could not read its
   * history: `@everyone` denied, or any role or member denied), and how many
   * private threads it holds (their messages land wherever it goes). Null
   * means the scan could not tell. Absent on an upload, whose export carries
   * no permissions, which the mapping step treats as needing a choice.
   */
  readable?: boolean | null;
  privateInDiscord?: boolean | null;
  privateThreads?: number;
  /**
   * Bot path only, for a channel private in Discord: the Discord roles that
   * could read it, which "Same as Discord" gates it on (#2818). Null when the
   * scan could not tell.
   */
  readerRoleIds?: string[] | null;
  /**
   * Bot path only: whether Discord made the channel read-only, none of its
   * ordinary readers able to talk there (an announcements-style channel,
   * #3697), which
   * makes the channel it creates read-only by default. Null or absent means
   * not known, and the channel is postable by whoever can read it.
   */
  readOnlyInDiscord?: boolean | null;
  /**
   * Bot path only: how many threads the channel holds (they follow it), and
   * its category's place in Discord, which is the order kept categories come
   * in. Absent on an upload.
   */
  threads?: number;
  categoryPosition?: number | null;
}

export interface StagedRole {
  roleId: string;
  roleName: string;
}

export interface StagedExport {
  guildName: string | null;
  channels: StagedChannel[];
  roles: StagedRole[];
  exportCount: number;
  mediaCount: number;
  /** Files skipped because the manifest already had them — a resumed upload. */
  resumedCount: number;
  pendingUploads: number;
}
