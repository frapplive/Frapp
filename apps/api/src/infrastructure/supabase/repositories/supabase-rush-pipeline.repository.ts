import { Inject, Injectable } from '@nestjs/common';
import type { RushClosedReason, RushContactKind } from '@repo/validation';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';
import { fetchCountedPages, type PageReader } from '../supabase.utils';
import { chunkIds } from '#domain/utils/chunk-ids';
import type {
  IRushPipelineRepository,
  RushStageWrite,
} from '#domain/repositories/rush-pipeline.repository.interface';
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
} from '#domain/entities/rush-pipeline.entity';
import type {
  RushCandidate,
  RushCandidateRow,
  RushCandidateTableRow,
} from '#domain/entities/rush-candidate.entity';

/**
 * Every row of a paged read, or only those of `candidateIds`, whose lists are
 * kept short enough for a request line. A candidate's rows come from one
 * list, so the read's order holds within each candidate.
 */
async function readRows<T>(
  candidateIds: readonly string[] | undefined,
  page: (ids: string[] | undefined) => PageReader<T>,
): Promise<T[]> {
  const lists = candidateIds ? chunkIds(candidateIds) : [undefined];
  const reads = await Promise.all(
    lists.map((ids) => fetchCountedPages(page(ids), { pageSize: 1000 })),
  );
  return reads.flatMap(({ rows }) => rows);
}

@Injectable()
export class SupabaseRushPipelineRepository implements IRushPipelineRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async listStages(chapterId: string): Promise<RushStage[]> {
    const { data, error } = await this.supabase
      .from('rush_stages')
      .select('*')
      .eq('chapter_id', chapterId)
      .order('position', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async insertStagesIfMissing(
    chapterId: string,
    stages: readonly RushStageWrite[],
  ): Promise<void> {
    const { error } = await this.supabase.from('rush_stages').upsert(
      stages.map((stage) => ({
        chapter_id: chapterId,
        key: stage.key,
        label: stage.label,
        category: stage.category,
        position: stage.position,
        hidden: stage.hidden,
      })),
      { onConflict: 'chapter_id,key', ignoreDuplicates: true },
    );
    if (error) throw new SupabaseQueryError(error);
  }

  async saveStages(
    chapterId: string,
    stages: readonly RushStageWrite[],
  ): Promise<RushStage[]> {
    const now = new Date().toISOString();
    const existing = stages.filter((stage) => stage.id);
    const added = stages.filter((stage) => !stage.id);
    // One update per stage, each filtered on the chapter, so an id from
    // another chapter matches nothing. A chapter has at most 30 stages.
    const results = await Promise.all(
      existing.map((stage) =>
        this.supabase
          .from('rush_stages')
          .update({
            label: stage.label,
            position: stage.position,
            hidden: stage.hidden,
            updated_at: now,
          })
          .eq('id', stage.id!)
          .eq('chapter_id', chapterId),
      ),
    );
    for (const { error } of results) {
      if (error) throw new SupabaseQueryError(error);
    }
    if (added.length > 0) {
      const { error } = await this.supabase.from('rush_stages').insert(
        added.map((stage) => ({
          chapter_id: chapterId,
          key: stage.key,
          label: stage.label,
          category: stage.category,
          position: stage.position,
          hidden: stage.hidden,
        })),
      );
      if (error) throw new SupabaseQueryError(error);
    }
    return this.listStages(chapterId);
  }

  async listCandidates(
    chapterId: string,
    candidateIds?: readonly string[],
  ): Promise<RushCandidateTableRow[]> {
    // Paged, as the board's tag links and ratings are: PostgREST caps a
    // response at 1000 rows with no error, and candidates accumulate across
    // every rush the chapter runs. `id` breaks a `created_at` tie. Stages and
    // tags stay one read: they are the chapter's own short configuration.
    return readRows(candidateIds, (ids) => (from, to, withCount) => {
      const query = this.supabase
        .from('rush_candidates')
        .select('*', withCount ? { count: 'exact' } : undefined)
        .eq('chapter_id', chapterId);
      return (ids ? query.in('id', ids) : query)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to);
    });
  }

  async findCandidate(
    candidateId: string,
    chapterId: string,
  ): Promise<RushCandidateTableRow | null> {
    const { data, error } = await this.supabase
      .from('rush_candidates')
      .select('*')
      .eq('id', candidateId)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async setCandidateStage(
    candidateId: string,
    chapterId: string,
    stage: string,
    closedReason: RushClosedReason | null,
  ): Promise<RushCandidate> {
    const { data, error } = await this.supabase
      .from('rush_candidates')
      .update({ stage, closed_reason: closedReason })
      .eq('id', candidateId)
      .eq('chapter_id', chapterId)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async listTags(chapterId: string): Promise<RushTag[]> {
    const { data, error } = await this.supabase
      .from('rush_tags')
      .select('*')
      .eq('chapter_id', chapterId)
      .order('label', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findTag(tagId: string, chapterId: string): Promise<RushTag | null> {
    const { data, error } = await this.supabase
      .from('rush_tags')
      .select('*')
      .eq('id', tagId)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async createTag(chapterId: string, label: string): Promise<RushTag> {
    const { data, error } = await this.supabase
      .from('rush_tags')
      .insert({ chapter_id: chapterId, label })
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async renameTag(
    tagId: string,
    chapterId: string,
    label: string,
  ): Promise<RushTag> {
    const { data, error } = await this.supabase
      .from('rush_tags')
      .update({ label })
      .eq('id', tagId)
      .eq('chapter_id', chapterId)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async deleteTag(tagId: string, chapterId: string): Promise<void> {
    const { error } = await this.supabase
      .from('rush_tags')
      .delete()
      .eq('id', tagId)
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
  }

  async listCandidateTags(chapterId: string): Promise<RushCandidateTag[]> {
    // Paged past PostgREST's 1000-row cap; the primary key orders it totally.
    const { rows } = await fetchCountedPages(
      (from, to, withCount) =>
        this.supabase
          .from('rush_candidate_tags')
          .select('*', withCount ? { count: 'exact' } : undefined)
          .eq('chapter_id', chapterId)
          .order('candidate_id', { ascending: true })
          .order('tag_id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
    return rows;
  }

  async setCandidateTags(
    candidateId: string,
    chapterId: string,
    tagIds: readonly string[],
  ): Promise<void> {
    // Delete what's no longer wanted, then add what's new: a retry of the
    // same list converges, and a tag kept on both sides is never touched.
    let removal = this.supabase
      .from('rush_candidate_tags')
      .delete()
      .eq('candidate_id', candidateId)
      .eq('chapter_id', chapterId);
    if (tagIds.length > 0) {
      removal = removal.not('tag_id', 'in', `(${tagIds.join(',')})`);
    }
    const { error: removeError } = await removal;
    if (removeError) throw new SupabaseQueryError(removeError);
    if (tagIds.length === 0) return;
    const { error } = await this.supabase.from('rush_candidate_tags').upsert(
      tagIds.map((tagId) => ({
        candidate_id: candidateId,
        tag_id: tagId,
        chapter_id: chapterId,
      })),
      { onConflict: 'candidate_id,tag_id', ignoreDuplicates: true },
    );
    if (error) throw new SupabaseQueryError(error);
  }

  async listRatings(
    chapterId: string,
    candidateIds?: readonly string[],
  ): Promise<RushCandidateRating[]> {
    // Paged: one row per candidate per rater passes PostgREST's 1000-row cap
    // within a single rush. The primary key orders it totally.
    return readRows(candidateIds, (ids) => (from, to, withCount) => {
      const query = this.supabase
        .from('rush_candidate_ratings')
        .select('*', withCount ? { count: 'exact' } : undefined)
        .eq('chapter_id', chapterId);
      return (ids ? query.in('candidate_id', ids) : query)
        .order('candidate_id', { ascending: true })
        .order('rater_id', { ascending: true })
        .range(from, to);
    });
  }

  async upsertRating(
    candidateId: string,
    chapterId: string,
    raterId: string,
    rating: number,
  ): Promise<void> {
    const { error } = await this.supabase.from('rush_candidate_ratings').upsert(
      {
        candidate_id: candidateId,
        chapter_id: chapterId,
        rater_id: raterId,
        rating,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'candidate_id,rater_id' },
    );
    if (error) throw new SupabaseQueryError(error);
  }

  async listFormSubmissions(
    chapterId: string,
    candidateIds?: readonly string[],
  ): Promise<RushFormSubmission[]> {
    // Paged: a big rush's form passes PostgREST's 1000-row cap. `id` breaks a
    // tie between two sent at the same instant.
    const rows = await readRows(
      candidateIds,
      (ids) => (from, to, withCount) => {
        const query = this.supabase
          .from('interest_form_submissions')
          .select(
            'candidate_id, link_candidate_id, class_year, referrer_user_id, referrer_text, created_at',
            withCount ? { count: 'exact' } : undefined,
          )
          .eq('chapter_id', chapterId)
          .not('candidate_id', 'is', null);
        return (ids ? query.in('candidate_id', ids) : query)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to);
      },
    );
    return rows.flatMap((row) =>
      row.candidate_id ? [{ ...row, candidate_id: row.candidate_id }] : [],
    );
  }

  async listProspectInvites(
    chapterId: string,
  ): Promise<RushProspectInviteRow[]> {
    const { rows } = await fetchCountedPages(
      (from, to, withCount) =>
        this.supabase
          .from('invites')
          .select(
            'rush_candidate_id, created_by, created_at, used_at, expires_at',
            withCount ? { count: 'exact' } : undefined,
          )
          .eq('chapter_id', chapterId)
          .not('rush_candidate_id', 'is', null)
          .is('revoked_at', null)
          .is('email_failed_at', null)
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to),
      { pageSize: 1000 },
    );
    return rows.flatMap((row) =>
      row.rush_candidate_id
        ? [{ ...row, rush_candidate_id: row.rush_candidate_id }]
        : [],
    );
  }

  async listNotes(
    candidateId: string,
    chapterId: string,
  ): Promise<RushCandidateNote[]> {
    const { data, error } = await this.supabase
      .from('rush_candidate_notes')
      .select('*')
      .eq('candidate_id', candidateId)
      .eq('chapter_id', chapterId)
      .order('created_at', { ascending: false });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findNote(
    noteId: string,
    candidateId: string,
    chapterId: string,
  ): Promise<RushCandidateNote | null> {
    const { data, error } = await this.supabase
      .from('rush_candidate_notes')
      .select('*')
      .eq('id', noteId)
      .eq('candidate_id', candidateId)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async createNote(
    candidateId: string,
    chapterId: string,
    authorId: string,
    body: string,
  ): Promise<RushCandidateNote> {
    const { data, error } = await this.supabase
      .from('rush_candidate_notes')
      .insert({
        candidate_id: candidateId,
        chapter_id: chapterId,
        author_id: authorId,
        body,
      })
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async updateNote(
    noteId: string,
    chapterId: string,
    body: string,
  ): Promise<RushCandidateNote> {
    const { data, error } = await this.supabase
      .from('rush_candidate_notes')
      .update({ body, updated_at: new Date().toISOString() })
      .eq('id', noteId)
      .eq('chapter_id', chapterId)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async deleteNote(noteId: string, chapterId: string): Promise<void> {
    const { error } = await this.supabase
      .from('rush_candidate_notes')
      .delete()
      .eq('id', noteId)
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
  }

  async listContacts(
    candidateId: string,
    chapterId: string,
  ): Promise<RushCandidateContact[]> {
    const { data, error } = await this.supabase
      .from('rush_candidate_contacts')
      .select('*')
      .eq('candidate_id', candidateId)
      .eq('chapter_id', chapterId)
      .order('contacted_on', { ascending: false })
      .order('created_at', { ascending: false });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async createContact(input: {
    candidateId: string;
    chapterId: string;
    loggedBy: string;
    kind: RushContactKind;
    contactedOn: string;
    note: string | null;
  }): Promise<RushCandidateContact> {
    const { data, error } = await this.supabase
      .from('rush_candidate_contacts')
      .insert({
        candidate_id: input.candidateId,
        chapter_id: input.chapterId,
        logged_by: input.loggedBy,
        kind: input.kind,
        contacted_on: input.contactedOn,
        note: input.note,
      })
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async advanceLastContact(
    candidateId: string,
    chapterId: string,
    contactedOn: string,
    loggedBy: string,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('rush_candidates')
      .update({ last_contact_on: contactedOn, last_contact_by: loggedBy })
      .eq('id', candidateId)
      .eq('chapter_id', chapterId)
      .or(`last_contact_on.is.null,last_contact_on.lte.${contactedOn}`);
    if (error) throw new SupabaseQueryError(error);
  }

  async setOwner(
    candidateId: string,
    chapterId: string,
    ownerId: string | null,
    onlyIfOwnedBy?: string | null,
  ): Promise<RushCandidateRow | null> {
    let query = this.supabase
      .from('rush_candidates')
      .update({ owner_id: ownerId })
      .eq('id', candidateId)
      .eq('chapter_id', chapterId);
    if (onlyIfOwnedBy === null) query = query.is('owner_id', null);
    else if (onlyIfOwnedBy !== undefined) {
      query = query.eq('owner_id', onlyIfOwnedBy);
    }
    const { data, error } = await query.select().maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async setFollowUp(
    candidateId: string,
    chapterId: string,
    followUp: { on: string; note: string | null; userId: string } | null,
  ): Promise<RushCandidateRow> {
    const { data, error } = await this.supabase
      .from('rush_candidates')
      .update({
        follow_up_on: followUp?.on ?? null,
        follow_up_note: followUp?.note ?? null,
        follow_up_user_id: followUp?.userId ?? null,
      })
      .eq('id', candidateId)
      .eq('chapter_id', chapterId)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findSettings(chapterId: string): Promise<RushSettingsRow | null> {
    const { data, error } = await this.supabase
      .from('rush_settings')
      .select('*')
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async saveSettings(
    chapterId: string,
    patch: RushSettingsPatch & { card_channel_warned_at?: null },
  ): Promise<RushSettingsRow> {
    // An upsert writes only the columns it names, so a field the patch leaves
    // out keeps its value on an existing row and its default on a new one.
    const { data, error } = await this.supabase
      .from('rush_settings')
      .upsert(
        {
          chapter_id: chapterId,
          ...patch,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'chapter_id' },
      )
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async claimCardChannelWarning(
    chapterId: string,
    channelId: string,
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('rush_settings')
      .update({ card_channel_warned_at: new Date().toISOString() })
      .eq('chapter_id', chapterId)
      .eq('card_channel_id', channelId)
      .is('card_channel_warned_at', null)
      .select('chapter_id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  async releaseCardChannelWarning(
    chapterId: string,
    channelId: string,
  ): Promise<void> {
    const { error } = await this.supabase
      .from('rush_settings')
      .update({ card_channel_warned_at: null })
      .eq('chapter_id', chapterId)
      .eq('card_channel_id', channelId);
    if (error) throw new SupabaseQueryError(error);
  }
}
