import type {
  RushClosedReason,
  RushContactKind,
  RushStageCategory,
} from '@repo/validation';
import type {
  RushCandidateContact,
  RushCandidateNote,
  RushCandidateRating,
  RushCandidateTag,
  RushFormSubmission,
  RushProspectInviteRow,
  RushSettingsPatch,
  RushSettingsRow,
  RushStage,
  RushTag,
} from '../entities/rush-pipeline.entity';
import type {
  RushCandidate,
  RushCandidateRow,
  RushCandidateTableRow,
} from '../entities/rush-candidate.entity';

export const RUSH_PIPELINE_REPOSITORY = 'RUSH_PIPELINE_REPOSITORY';

/** One row of a stage list being saved; `id` is absent for a new stage. */
export interface RushStageWrite {
  id?: string;
  key: string;
  label: string;
  category: RushStageCategory;
  position: number;
  hidden: boolean;
}

/**
 * The recruitment pipeline's chapter-scoped tables (#5924): stages, tags,
 * notes and ratings. Every read and write is filtered on `chapter_id`.
 */
export interface IRushPipelineRepository {
  listStages(chapterId: string): Promise<RushStage[]>;
  /** Inserts the given stages, skipping any key the chapter already has. */
  insertStagesIfMissing(
    chapterId: string,
    stages: readonly RushStageWrite[],
  ): Promise<void>;
  /** Writes the whole list: updates rows with an id, inserts the rest. */
  saveStages(
    chapterId: string,
    stages: readonly RushStageWrite[],
  ): Promise<RushStage[]>;

  /** With the PNM link, for the board's `origin`. All, or only `candidateIds`. */
  listCandidates(
    chapterId: string,
    candidateIds?: readonly string[],
  ): Promise<RushCandidateTableRow[]>;
  /** One candidate's whole row, the PNM link included, or null. */
  findCandidate(
    candidateId: string,
    chapterId: string,
  ): Promise<RushCandidateTableRow | null>;
  setCandidateStage(
    candidateId: string,
    chapterId: string,
    stage: string,
    closedReason: RushClosedReason | null,
  ): Promise<RushCandidate>;

  listTags(chapterId: string): Promise<RushTag[]>;
  findTag(tagId: string, chapterId: string): Promise<RushTag | null>;
  createTag(chapterId: string, label: string): Promise<RushTag>;
  renameTag(tagId: string, chapterId: string, label: string): Promise<RushTag>;
  deleteTag(tagId: string, chapterId: string): Promise<void>;
  listCandidateTags(chapterId: string): Promise<RushCandidateTag[]>;
  /** Replaces the candidate's tags with exactly these. */
  setCandidateTags(
    candidateId: string,
    chapterId: string,
    tagIds: readonly string[],
  ): Promise<void>;

  /** Every candidate's, or only those of `candidateIds`. */
  listRatings(
    chapterId: string,
    candidateIds?: readonly string[],
  ): Promise<RushCandidateRating[]>;
  upsertRating(
    candidateId: string,
    chapterId: string,
    raterId: string,
    rating: number,
  ): Promise<void>;

  /**
   * Every interest-form submission that has a prospect, newest first: who
   * signed up and when, and which namesakes are offered (#5985). With
   * `candidateIds`, only theirs, newest first for each.
   */
  listFormSubmissions(
    chapterId: string,
    candidateIds?: readonly string[],
  ): Promise<RushFormSubmission[]>;

  /**
   * Every invite sent from a prospect, newest first, without the ones turned
   * off and the ones whose email never went out.
   */
  listProspectInvites(chapterId: string): Promise<RushProspectInviteRow[]>;

  listNotes(
    candidateId: string,
    chapterId: string,
  ): Promise<RushCandidateNote[]>;
  findNote(
    noteId: string,
    candidateId: string,
    chapterId: string,
  ): Promise<RushCandidateNote | null>;
  createNote(
    candidateId: string,
    chapterId: string,
    authorId: string,
    body: string,
  ): Promise<RushCandidateNote>;
  updateNote(
    noteId: string,
    chapterId: string,
    body: string,
  ): Promise<RushCandidateNote>;
  deleteNote(noteId: string, chapterId: string): Promise<void>;

  // Contacts, owner, follow-ups and settings (#5934) -------------------------

  /** A candidate's logged contacts, newest day first. */
  listContacts(
    candidateId: string,
    chapterId: string,
  ): Promise<RushCandidateContact[]>;
  createContact(input: {
    candidateId: string;
    chapterId: string;
    loggedBy: string;
    kind: RushContactKind;
    contactedOn: string;
    note: string | null;
  }): Promise<RushCandidateContact>;
  /**
   * Moves the candidate's last contact to this one, only forward: a row
   * whose `last_contact_on` is already later keeps it, so two contacts
   * logged at once settle on the later day.
   */
  advanceLastContact(
    candidateId: string,
    chapterId: string,
    contactedOn: string,
    loggedBy: string,
  ): Promise<void>;
  /**
   * Sets the owner. With `onlyIfOwnedBy`, the write lands only while the
   * current owner is that value (`null`: unowned), so two claims at once
   * leave one owner; `null` comes back for the one that lost.
   */
  setOwner(
    candidateId: string,
    chapterId: string,
    ownerId: string | null,
    onlyIfOwnedBy?: string | null,
  ): Promise<RushCandidateRow | null>;
  /** Sets the one open follow-up, or clears it with `null`. */
  setFollowUp(
    candidateId: string,
    chapterId: string,
    followUp: { on: string; note: string | null; userId: string } | null,
  ): Promise<RushCandidateRow>;
  findSettings(chapterId: string): Promise<RushSettingsRow | null>;
  /** Writes the fields `patch` names, creating the row on the first save. */
  saveSettings(
    chapterId: string,
    patch: RushSettingsPatch & { card_channel_warned_at?: null },
  ): Promise<RushSettingsRow>;
  /**
   * Marks the card channel's "no longer private enough" notice as sent, if
   * the channel is still `channelId` and no notice went yet (#5985). True
   * when this call is the one that marked it, so the notice goes once.
   */
  claimCardChannelWarning(
    chapterId: string,
    channelId: string,
  ): Promise<boolean>;
  /**
   * Clears that mark while the channel is still `channelId`, so the notice
   * is tried again: the claimer couldn't send it, or had no one to tell.
   */
  releaseCardChannelWarning(
    chapterId: string,
    channelId: string,
  ): Promise<void>;
}
