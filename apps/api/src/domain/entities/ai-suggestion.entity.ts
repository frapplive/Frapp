/**
 * An AI suggestion (#4309): a row of `ai_suggestions`. A proposal a person
 * accepts, edits then accepts, or dismisses. It never acts by itself and never
 * grants anything: accepting re-checks the accepter's permission at that
 * moment and commits through the ordinary service for its kind
 * (ADR-28 decision 11, spec/behavior/ai.md § Suggestions).
 */

/**
 * What accepting a suggestion makes. One value per kind handler. `event` is
 * an event added to the calendar by its own form, which the accept records
 * (#3930). `points` (a points change for one or many members) and
 * `new_event` (an event the accept creates) are proposed by the acting
 * agent (#718). `agenda_items` (items added to an event's agenda) and
 * `event_change` (an existing event's name, time, place, details or notes)
 * are proposed by Ask (2026-12-15, Paul).
 */
export const AI_SUGGESTION_KINDS = [
  'task',
  'event',
  'points',
  'new_event',
  'agenda_items',
  'event_change',
] as const;
export type AiSuggestionKind = (typeof AI_SUGGESTION_KINDS)[number];

/**
 * What a suggestion was drawn from. A source type with no access checker
 * registered is shown to nobody (fail closed). `task` is an earlier task
 * (last year's, #3930).
 *
 * `request` is a member's own request to the acting agent (#718): its
 * `source_id` is that member's user id, and only they can open it.
 */
export const AI_SUGGESTION_SOURCE_TYPES = [
  'meeting',
  'event',
  'channel',
  'task',
  'request',
] as const;
export type AiSuggestionSourceType =
  (typeof AI_SUGGESTION_SOURCE_TYPES)[number];

/**
 * `accepting` is the moment between Accept and the change being made: the row
 * keeps its text, so a failed commit puts it back to `pending` intact.
 */
export const AI_SUGGESTION_STATUSES = [
  'pending',
  'accepting',
  'accepted',
  'dismissed',
  'expired',
] as const;
export type AiSuggestionStatus = (typeof AI_SUGGESTION_STATUSES)[number];

/** The kind-specific proposal, as the kind handler normalized it. */
export type AiSuggestionPayload = Record<string, unknown>;

export interface AiSuggestion {
  id: string;
  chapter_id: string;
  /** One batch is one push (spec: one notification per batch). */
  batch_id: string;
  /** Position in its batch; `(batch_id, ordinal)` makes a retried write a no-op. */
  ordinal: number;
  /**
   * Its place among what its source proposes now (an action item's place in
   * the minutes), kept current each time the source is reconciled (#5489), so
   * a source's list reads in the source's order across batches. Null for a
   * source that doesn't reconcile, and for rows written before the column.
   */
  source_position: number | null;
  /** The AI run that produced it (#4310), when there is one. */
  run_id: string | null;
  /** The member the run acted for. */
  requested_for: string | null;
  kind: AiSuggestionKind;
  source_type: AiSuggestionSourceType;
  source_id: string;
  /** The proposal. Emptied (`{}`) once accepted, dismissed or expired. */
  payload: AiSuggestionPayload;
  /**
   * The words it came from, kept only when they appear word for word in the
   * source. Null when there was none, it failed the check, or it is decided.
   */
  quote: string | null;
  /** Whose words the quote is, when they are a member's. */
  quote_author_id: string | null;
  /** The permission the accepter must hold at the moment they accept. */
  required_permission: string;
  status: AiSuggestionStatus;
  /** Accepted with changes. */
  edited: boolean;
  decided_by: string | null;
  decided_at: string | null;
  /** The id of what accepting made (a task id for a task suggestion). */
  result_id: string | null;
  /**
   * Which thing in its source it was made from (an action item of the
   * minutes), as a fingerprint and never the words, so the same thing is not
   * proposed twice: unique per source and kind, and kept once decided. Null
   * for a proposal with nothing to tell it apart by.
   */
  dedupe_key: string | null;
  /**
   * The Ask turn (`ai_ask_traces.id`) that proposed it, when Ask did, so
   * what the member changed can be read beside that turn's trace.
   */
  ask_id: string | null;
  /**
   * The member's question, sealed with `AI_STORED_TEXT_KEY`, held only
   * while the card waits (Paul, 2026-11-22). Never sent to a client.
   */
  request_sealed: string | null;
  /**
   * True when the Ask turn that proposed it had read channel messages
   * first: the change log never keeps its words.
   */
  drew_on_chat: boolean;
  /** When its batch push went out; null while it is still owed. */
  notified_at: string | null;
  expires_at: string;
  created_at: string;
}

export type AiSuggestionDecision = 'accepted' | 'dismissed' | 'expired';

/**
 * What a person changed when they decided on a suggestion
 * (`ai_suggestion_changes`, `spec/behavior/ai.md` § Stored AI text). Codes,
 * ids and numbers in `fields`; the words only in `words_sealed`.
 */
export interface AiSuggestionChange {
  suggestion_id: string;
  chapter_id: string;
  member_id: string | null;
  decided_by: string | null;
  requested_for: string | null;
  ask_id: string | null;
  kind: string;
  source_type: string;
  decision: AiSuggestionDecision;
  via: 'card' | 'form' | null;
  fields: Record<string, unknown>;
  words_sealed: string | null;
  /**
   * Why it was dismissed, as a code (`AiSuggestionDismissReason`, or
   * `to_agenda`), when the member said. Null otherwise (2026-12-01).
   */
  reason: string | null;
  decided_at: string;
  expires_at: string;
}
