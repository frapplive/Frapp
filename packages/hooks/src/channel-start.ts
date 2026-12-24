/** A channel's trimmed description, or null for a blank one. */
export function channelDescription(
  description: string | null | undefined,
): string | null {
  const trimmed = description?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

/**
 * Channels the server writes to itself (`#chapter-audit`, the audit log's
 * mirror). Both clients mark them with the audit glyph, and the row menu
 * (`channel-row-actions.ts`) offers them no Edit or Delete.
 */
const SYSTEM_CHANNEL_NAMES: ReadonlySet<string> = new Set(["chapter-audit"]);

export function isSystemChannel(channel: { name: string }): boolean {
  return SYSTEM_CHANNEL_NAMES.has(channel.name);
}
