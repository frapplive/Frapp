import type {
  AiSuggestion,
  AiSuggestionChange,
  AiSuggestionKind,
  AiSuggestionSourceType,
} from '../entities/ai-suggestion.entity';

export const AI_SUGGESTION_REPOSITORY = 'AI_SUGGESTION_REPOSITORY';

/** A row to write, before the database fills its id, status and times. */
export type NewAiSuggestion = Pick<
  AiSuggestion,
  | 'batch_id'
  | 'ordinal'
  | 'run_id'
  | 'requested_for'
  | 'kind'
  | 'source_type'
  | 'source_id'
  | 'payload'
  | 'quote'
  | 'quote_author_id'
  | 'required_permission'
  | 'expires_at'
> & {
  dedupe_key?: string | null;
  ask_id?: string | null;
  request_sealed?: string | null;
  drew_on_chat?: boolean;
  source_position?: number | null;
};

/** A change log row as written; `decided_at` defaults to now. */
export type NewAiSuggestionChange = Omit<AiSuggestionChange, 'decided_at'> & {
  decided_at?: string;
};

export interface ListPendingAiSuggestionsQuery {
  /**
   * Only rows whose `required_permission` is one of these. `null` means no
   * filter, for a caller who holds the wildcard.
   */
  permissions: readonly string[] | null;
  source?: { type: AiSuggestionSourceType; id: string };
  /** Rows that have not expired at this instant. */
  now: string;
  /** Rows to skip, for reading past rows the caller can't see. */
  offset: number;
  limit: number;
}

export interface AiSuggestionClaim {
  /**
   * `accepting` holds the row, text and all, while the change is made;
   * `dismissed` decides it and empties its text in the same write.
   */
  status: 'accepting' | 'dismissed';
  decidedBy: string;
  edited: boolean;
  now: string;
}

/**
 * `ai_suggestions` (#4309). Chapter-first on every read and write a member
 * reaches. `expireDue` and `releaseStale` alone cross chapters, for the
 * hourly sweep.
 */
export interface IAiSuggestionRepository {
  /**
   * Writes a batch. Idempotent on `(batch_id, ordinal)`: a row already written
   * is left alone and not returned. Returns the rows this call wrote. Throws
   * a unique violation (`isUniqueViolation`) when a row's `dedupe_key` is
   * already taken for its source and kind, and then writes none of them.
   */
  insertBatch(
    chapterId: string,
    rows: readonly NewAiSuggestion[],
  ): Promise<AiSuggestion[]>;

  /**
   * Every suggestion of one kind ever made from a source and told apart by a
   * `dedupe_key`, whatever became of it: what a feature reads before it
   * proposes from that source again.
   */
  listKeyedForSource(
    chapterId: string,
    source: { type: AiSuggestionSourceType; id: string },
    kind: AiSuggestionKind,
  ): Promise<AiSuggestion[]>;

  /**
   * The one suggestion a source holds under `dedupeKey` for `kind`,
   * whatever became of it, or null. The key is unique per source and kind
   * (`idx_ai_suggestions_source_dedupe`), so this reads one row however many
   * the source has made (a chat hint, #6298).
   */
  findKeyed(
    chapterId: string,
    source: { type: AiSuggestionSourceType; id: string },
    kind: AiSuggestionKind,
    dedupeKey: string,
  ): Promise<AiSuggestion | null>;

  /**
   * Of `keys`, the ones some suggestion in the chapter made at or after
   * `since` carries, whatever its source and whatever became of it. For a
   * feature that raises a thing once across the chapter, not once per
   * source (#3930).
   */
  findTakenDedupeKeys(
    chapterId: string,
    keys: readonly string[],
    since: string,
  ): Promise<Set<string>>;

  /**
   * Withdraws waiting suggestions: the thing each was made from is gone from
   * its source, or changed. Only rows still `pending` go; one being accepted
   * or already decided stays. Returns how many went.
   */
  deletePending(chapterId: string, ids: readonly string[]): Promise<number>;

  /**
   * Moves waiting suggestions to their source's current order (#5489): each
   * row's `source_position` becomes the one given. A row decided meanwhile
   * is left as it is.
   */
  setSourcePositions(
    chapterId: string,
    positions: readonly { id: string; position: number }[],
  ): Promise<void>;

  /** A batch's waiting rows whose push has not gone out yet. */
  listUnnotified(chapterId: string, batchId: string): Promise<AiSuggestion[]>;

  /** Records that these rows' batch push went out. */
  markNotified(
    chapterId: string,
    ids: readonly string[],
    now: string,
  ): Promise<void>;

  findById(chapterId: string, id: string): Promise<AiSuggestion | null>;

  /**
   * These rows of one requester's source, whatever their status, for the
   * states of their own Ask cards (#7740). Ids not in the chapter or not of
   * that source are absent.
   */
  findForSource(
    chapterId: string,
    source: { type: AiSuggestionSourceType; id: string },
    ids: readonly string[],
  ): Promise<AiSuggestion[]>;

  /**
   * Waiting suggestions, filtered as the query says: newest first, or, for
   * one source, in the source's order (`source_position`) and then newest
   * first.
   */
  listPending(
    chapterId: string,
    query: ListPendingAiSuggestionsQuery,
  ): Promise<AiSuggestion[]>;

  /**
   * Takes a waiting, unexpired suggestion. Null when it was not waiting any
   * more (someone else took it, or it expired): the caller re-reads to say
   * which.
   */
  claim(
    chapterId: string,
    id: string,
    claim: AiSuggestionClaim,
  ): Promise<AiSuggestion | null>;

  /**
   * Finishes an accept: `accepting` to `accepted`, with what it made, and
   * empties its text. Null when the row is no longer `accepting` (its source
   * was deleted meanwhile).
   */
  finishAccept(
    chapterId: string,
    id: string,
    resultId: string,
  ): Promise<AiSuggestion | null>;

  /** Puts an accept whose commit failed back to waiting, text intact. */
  release(chapterId: string, id: string): Promise<void>;

  /**
   * Puts a dismissed suggestion back to waiting with its words, for Undo of
   * a suggestion handled another way (#5790). False when it isn't dismissed
   * any more, or has expired since.
   */
  reopen(
    chapterId: string,
    id: string,
    words: { payload: Record<string, unknown>; quote: string | null },
    now: string,
  ): Promise<boolean>;

  /**
   * Puts back every accept, in every chapter, left `accepting` since before
   * `before`: the API died between Accept and the change. Returns how many.
   */
  releaseStale(before: string): Promise<number>;

  /**
   * Expires every waiting suggestion whose time is up, in every chapter, and
   * empties its text. Returns one entry per row expired.
   */
  expireDue(now: string): Promise<
    {
      id: string;
      chapter_id: string;
      kind: AiSuggestionKind;
      source_type: AiSuggestion['source_type'];
      requested_for: string | null;
      ask_id: string | null;
    }[]
  >;

  /**
   * Keeps what a person changed when deciding a suggestion
   * (`ai_suggestion_changes`). A row already kept for the suggestion is left
   * as it is, so a retried decision writes nothing twice.
   */
  recordChanges(rows: readonly NewAiSuggestionChange[]): Promise<void>;

  /**
   * Deletes every change log row a person decided or that was made for
   * them, in every chapter, and empties the sealed question on their
   * waiting cards: they said No on the AI sheet. Returns how many rows went.
   */
  deleteChangesForUser(userId: string): Promise<number>;

  /**
   * Deletes one suggestion's change log row: its decision was taken back
   * (Undo after it was sent to the agenda), so the decision it records no
   * longer stands and the next one is kept in its place.
   */
  deleteChange(chapterId: string, suggestionId: string): Promise<void>;

  /** Deletes every change log row past its `expires_at`. Returns how many. */
  deleteExpiredChanges(now: string): Promise<number>;

  /**
   * One chapter's change log rows of one source type decided since `since`,
   * newest first, at most `limit`: what a later suggestion in that chapter
   * learns from (2026-12-01, `spec/behavior/ai.md` § Stored AI text).
   */
  listRecentChanges(query: {
    chapterId: string;
    sourceType: string;
    since: string;
    limit: number;
  }): Promise<AiSuggestionChange[]>;

  /**
   * These suggestions' change log rows as codes (never the sealed words):
   * the decision, the field verdicts and the dismiss reason. How a minutes
   * draft learns which earlier action items officers made tasks, reworded,
   * gave to someone else or dismissed (2026-12-01). A suggestion whose row
   * is gone (a No on the AI sheet, past 90 days) has none.
   */
  listChangeCodes(
    chapterId: string,
    suggestionIds: readonly string[],
  ): Promise<
    Pick<
      AiSuggestionChange,
      'suggestion_id' | 'decision' | 'fields' | 'reason'
    >[]
  >;

  /**
   * Takes a person's words out of every suggestion that quotes them, in every
   * chapter: they said No on the AI sheet, which covers every chapter they
   * are in (#4308). The suggestion stays and shows its source without the
   * quote. Returns how many rows changed; running it again changes none.
   */
  dropQuotesBy(userId: string): Promise<number>;
}
