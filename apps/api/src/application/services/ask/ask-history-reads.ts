import type { AskAnswer, AskSourceTarget } from '@repo/validation';

/**
 * One thing an answer was given to write from, kept sealed on its saved turn
 * so each later open can ask again whether its member may still open it
 * (#7425, Paul's pick of 2026-12-11; `spec/behavior/ai.md` § One
 * conversation). Ids only: the words are the answer's own.
 *
 * - `message`: a channel message, or a stretch of one channel's chat. A
 *   chat source whose channel was not known is kept with a null channel,
 *   which no check passes.
 * - `document`, `meeting`, `backwork`: a record by id.
 * - `tool`: a live read, by the tool's name; its rule is the permission and
 *   module of the route it mirrors (`toolsMemberMayUse`).
 */
export type AskHistoryRead =
  | {
      type: 'message';
      channel_id: string | null;
      message_id: string | null;
    }
  | { type: 'document'; document_id: string }
  | { type: 'meeting'; meeting_id: string }
  | { type: 'backwork'; backwork_id: string }
  | { type: 'tool'; name: string };

/** What an answer read, as `AskInput.onSourcesRead` hands it to History. */
export interface AskSourcesRead {
  /** Whose channel messages were among the sources, cited or not. */
  authorIds: readonly string[];
  /** Every source given to the model, cited or not, and the live reads. */
  reads: readonly AskHistoryRead[];
}

/**
 * What a source's link names as a read, for the ones that name a record.
 * A live-data page is not one: the tool that read it is kept by name.
 */
export function readOfTarget(
  target: AskSourceTarget | null,
): AskHistoryRead | null {
  switch (target?.type) {
    case 'message':
      return {
        type: 'message',
        channel_id: target.channel_id,
        message_id: target.message_id,
      };
    case 'document':
      return { type: 'document', document_id: target.document_id };
    case 'meeting':
      return { type: 'meeting', meeting_id: target.meeting_id };
    case 'backwork':
      return { type: 'backwork', backwork_id: target.backwork_id };
    default:
      return null;
  }
}

/** The same read once, in the order first seen. */
export function uniqueReads(
  reads: readonly AskHistoryRead[],
): AskHistoryRead[] {
  const seen = new Set<string>();
  const kept: AskHistoryRead[] = [];
  for (const read of reads) {
    const key = JSON.stringify(read);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(read);
  }
  return kept;
}

/**
 * A turn saved before reads were kept (staging, 2026-12-08 to this change):
 * what can still be checked, from the sources it cites. Two shapes can't be
 * proven safe and get a read no check passes, so they are taken out on first
 * open: an answer that read chat but cites no message (which channel is not
 * known), and one with a live-data source (which tool, and so which
 * permission, is not known).
 */
export function readsOfOldAnswer(
  answer: AskAnswer,
  readChat: boolean,
): AskHistoryRead[] {
  const reads: AskHistoryRead[] = [];
  for (const source of answer.sources) {
    const target = source.target as AskSourceTarget | null | undefined;
    if (target?.type === 'page') {
      reads.push({ type: 'tool', name: '' });
      continue;
    }
    const read = readOfTarget(target ?? null);
    if (read) reads.push(read);
  }
  if (readChat && !reads.some((read) => read.type === 'message')) {
    reads.push({ type: 'message', channel_id: null, message_id: null });
  }
  return uniqueReads(reads);
}
