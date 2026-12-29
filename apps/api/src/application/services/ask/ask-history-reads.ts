import type {
  AskAnswer,
  AskAttachedShown,
  AskSourceTarget,
} from '@repo/validation';

/**
 * One thing an answer was given to write from, kept sealed on its saved turn
 * so each later open can ask again whether its member may still open it
 * (#7425, Paul's pick of 2026-12-11; `spec/behavior/ai.md` §
 * Threads). Ids only: the words are the answer's own.
 *
 * - `message`: a channel message, or a channel alone (a stretch of chat with
 *   no message to point at, a channel the answer names, or the channel the
 *   member asked from). A chat source whose channel was not known is kept
 *   with a null channel, which no check passes.
 * - `document`, `meeting`, `event`, `task`, `backwork`: a record by id.
 * - `tool`: a live read, by the tool's name; its rule is the permission and
 *   module of the route it mirrors (`toolsMemberMayUse`), and `permission`
 *   too when the read gave an officer more than the tool gives everyone.
 */
export type AskHistoryRead =
  | {
      type: 'message';
      channel_id: string | null;
      message_id: string | null;
    }
  | { type: 'document'; document_id: string }
  | { type: 'meeting'; meeting_id: string }
  | { type: 'event'; event_id: string }
  | { type: 'task'; task_id: string }
  | { type: 'backwork'; backwork_id: string }
  | { type: 'tool'; name: string; permission?: string };

/** What an answer read, as `AskInput.onSourcesRead` hands it to History. */
export interface AskSourcesRead {
  /** Whose channel messages were among the sources, cited or not. */
  authorIds: readonly string[];
  /** Every source given to the model, cited or not, and the live reads. */
  reads: readonly AskHistoryRead[];
  /** The records attached, or the channel asked from, as chips on the question. */
  attached?: readonly AskAttachedShown[];
}

/** A channel alone: passes while the member can open the channel. */
export function channelRead(channelId: string): AskHistoryRead {
  return { type: 'message', channel_id: channelId, message_id: null };
}

/** An attached record as a read: its name shows while its member can open it. */
export function readOfAttached({
  kind,
  id,
}: Pick<AskAttachedShown, 'kind' | 'id'>): AskHistoryRead {
  switch (kind) {
    case 'channel':
      return channelRead(id);
    case 'event':
      return { type: 'event', event_id: id };
    case 'task':
      return { type: 'task', task_id: id };
  }
}

/** A read no check passes: a source whose record is not known. */
export const UNKNOWN_READ: AskHistoryRead = {
  type: 'message',
  channel_id: null,
  message_id: null,
};

/** A source as both a live source and a kept chip carry it. */
interface SourceLike {
  /** `message:<id>`, `document:<id>:<chunk>`, `event:<id>`, `tool:<name>`… */
  id: string;
  target: AskSourceTarget | { type: string } | null | undefined;
}

/**
 * The record a source is, from its link or, for an event (whose link is the
 * calendar page), its id. Null for live data, which is kept by the tool's
 * name instead.
 */
export function readOfSource(source: SourceLike): AskHistoryRead | null {
  const target = source.target as AskSourceTarget | null | undefined;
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
      break;
  }
  const event = /^event:([^:]+)/.exec(source.id);
  return event ? { type: 'event', event_id: event[1] } : null;
}

/**
 * A live read that gave an officer more than its tool gives everyone, with
 * the permission that did (`AgentSource.permission`). A server from before
 * it checks the tool alone.
 */
export function readOfOfficerSource(source: {
  id: string;
  permission?: string;
}): AskHistoryRead | null {
  if (!source.permission) return null;
  const tool = /^tool:([^:]+)/.exec(source.id);
  return tool
    ? { type: 'tool', name: tool[1], permission: source.permission }
    : UNKNOWN_READ;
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
 * A turn saved before reads were kept (staging, from 2026-12-08 until
 * #7425 shipped): what can still be checked, from the sources it cites.
 * What can't be proven safe gets a read no check passes, so it is taken out
 * on first open: a cited source that names no record (live data, whose tool
 * and so whose permission is not known; a list of channels), and an answer
 * that read chat but cites no message (which channel is not known).
 */
export function readsOfOldAnswer(
  answer: AskAnswer,
  readChat: boolean,
): AskHistoryRead[] {
  const reads = answer.sources.map(
    (source) => readOfSource(source) ?? UNKNOWN_READ,
  );
  if (readChat && !reads.some((read) => read.type === 'message')) {
    reads.push(UNKNOWN_READ);
  }
  return uniqueReads(reads);
}
