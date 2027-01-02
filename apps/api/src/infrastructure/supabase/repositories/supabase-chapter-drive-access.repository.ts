import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type { FrappSupabaseClient } from '../database.types';
import type {
  ChapterDriveAccess,
  ChapterDriveAccessAccount,
  ChapterDriveAccessFolder,
} from '#domain/entities/chapter-drive-access.entity';
import type {
  ChapterDriveAccessResult,
  IChapterDriveAccessRepository,
} from '#domain/repositories/chapter-drive-access.repository.interface';
import { isUniqueViolation } from '#domain/constants/postgres-error-codes';
import { SupabaseQueryError } from '../supabase-query-error';
import { fetchAllPages } from '../supabase.utils';

const PAGE_SIZE = 1000;

/**
 * Who opens a chapter's Drive folders (#6598). Every read and write names one
 * chapter; only `claim` crosses them, and it is the worker's. The tables enable
 * RLS with no policies, so only the API (service role) reaches them.
 */
@Injectable()
export class SupabaseChapterDriveAccessRepository implements IChapterDriveAccessRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async find(chapterId: string): Promise<ChapterDriveAccess | null> {
    const { data, error } = await this.supabase
      .from('chapter_drive_access')
      .select('*')
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async startReview(review: {
    chapter_id: string;
    folder_id: string;
    requested_by: string;
    now: Date;
    drop_at: Date;
  }): Promise<ChapterDriveAccess | null> {
    const now = review.now.toISOString();
    const fresh = {
      folder_id: review.folder_id,
      requested_by: review.requested_by,
      due_at: now,
      check_due_at: review.drop_at.toISOString(),
      read_since: now,
      folders_total: 0,
      folders_left: 0,
      checked_at: null,
      problem: null,
      problem_folder_id: null,
      problem_since: null,
    };
    const made = await this.supabase
      .from('chapter_drive_access')
      .insert({ chapter_id: review.chapter_id, state: 'review', ...fresh })
      .select()
      .maybeSingle();
    if (!made.error) return made.data;
    if (!isUniqueViolation(made.error)) {
      throw new SupabaseQueryError(made.error);
    }
    const { data, error } = await this.supabase
      .from('chapter_drive_access')
      .update(fresh)
      .eq('chapter_id', review.chapter_id)
      .eq('state', 'review')
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async turnOn(
    review: Pick<
      ChapterDriveAccess,
      'chapter_id' | 'revision' | 'folders_total'
    >,
    userId: string,
    now: Date,
    nextCheck: Date,
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('chapter_drive_access')
      .update({
        state: 'on',
        requested_by: userId,
        revision: review.revision + 1,
        due_at: now.toISOString(),
        check_due_at: nextCheck.toISOString(),
        // Shown as still to do until the first run has worked out how many are.
        folders_left: review.folders_total,
        checked_at: null,
      })
      .eq('chapter_id', review.chapter_id)
      .eq('state', 'review')
      .eq('revision', review.revision)
      .not('checked_at', 'is', null)
      .select('chapter_id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  async turnOff(chapterId: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('chapter_drive_access')
      .delete()
      .eq('chapter_id', chapterId)
      .select('chapter_id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }

  /**
   * Copied by `scheduled_work_due` (google_drive_access): widen this and widen
   * that too, or the probe skips the rows only this read finds (#6061).
   */
  async claim(
    now: Date,
    limit: number,
    leaseSeconds: number,
  ): Promise<ChapterDriveAccess[]> {
    const { data, error } = await this.supabase.rpc(
      'claim_chapter_drive_access',
      {
        p_now: now.toISOString(),
        p_limit: limit,
        p_lease_seconds: leaseSeconds,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async renew(
    chapterId: string,
    leaseToken: string,
    until: Date,
    progress?: Pick<ChapterDriveAccess, 'folders_total' | 'folders_left'>,
  ): Promise<number | null> {
    const { data, error } = await this.supabase
      .from('chapter_drive_access')
      .update({ lease_until: until.toISOString(), ...progress })
      .eq('chapter_id', chapterId)
      .eq('lease_token', leaseToken)
      .select('revision')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data ? data.revision : null;
  }

  async finish(
    chapterId: string,
    leaseToken: string,
    revision: number,
    result: ChapterDriveAccessResult,
  ): Promise<void> {
    const released = { lease_until: null, lease_token: null };
    const { data, error } = await this.supabase
      .from('chapter_drive_access')
      .update({ ...result, ...released })
      .eq('chapter_id', chapterId)
      .eq('lease_token', leaseToken)
      .eq('revision', revision)
      .select('chapter_id');
    if (error) throw new SupabaseQueryError(error);
    if ((data ?? []).length > 0) return;
    const { error: failed } = await this.supabase
      .from('chapter_drive_access')
      .update(released)
      .eq('chapter_id', chapterId)
      .eq('lease_token', leaseToken);
    if (failed) throw new SupabaseQueryError(failed);
  }

  async end(chapterId: string, leaseToken: string): Promise<void> {
    const { error } = await this.supabase
      .from('chapter_drive_access')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('lease_token', leaseToken);
    if (error) throw new SupabaseQueryError(error);
  }

  findFolders(chapterId: string): Promise<ChapterDriveAccessFolder[]> {
    // Paged: a short read past PostgREST's `max_rows` would plan from a Drive
    // with folders missing. (drive_folder_id) is unique within a chapter.
    return fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .from('chapter_drive_access_folders')
          .select('*', withCount ? { count: 'exact' } : undefined)
          .eq('chapter_id', chapterId)
          .order('drive_folder_id', { ascending: true })
          .range(from, to),
      { pageSize: PAGE_SIZE },
    );
  }

  async saveFolder(folder: ChapterDriveAccessFolder): Promise<void> {
    const { error } = await this.supabase
      .from('chapter_drive_access_folders')
      .upsert(folder, { onConflict: 'chapter_id,drive_folder_id' });
    if (error) throw new SupabaseQueryError(error);
  }

  async deleteFolder(chapterId: string, driveFolderId: string): Promise<void> {
    const { error } = await this.supabase
      .from('chapter_drive_access_folders')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('drive_folder_id', driveFolderId);
    if (error) throw new SupabaseQueryError(error);
  }

  findAccounts(chapterId: string): Promise<ChapterDriveAccessAccount[]> {
    return fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .from('chapter_drive_access_accounts')
          .select('*', withCount ? { count: 'exact' } : undefined)
          .eq('chapter_id', chapterId)
          .order('email', { ascending: true })
          .range(from, to),
      { pageSize: PAGE_SIZE },
    );
  }

  async saveAccount(account: ChapterDriveAccessAccount): Promise<void> {
    const { error } = await this.supabase
      .from('chapter_drive_access_accounts')
      .upsert(account, { onConflict: 'chapter_id,email' });
    if (error) throw new SupabaseQueryError(error);
  }

  async forgetAccount(chapterId: string, mailbox: string): Promise<void> {
    const { error } = await this.supabase
      .from('chapter_drive_access_accounts')
      .delete()
      .eq('chapter_id', chapterId)
      .eq('email', mailbox);
    if (error) throw new SupabaseQueryError(error);
  }

  findGoogleAccounts(
    chapterId: string,
  ): Promise<{ user_id: string; email: string }[]> {
    // Paged: a short read would take whoever is missing from it off the Drive.
    // (user_id, email) is unique in the function's answer.
    return fetchAllPages(
      (from, to, withCount) =>
        this.supabase
          .rpc(
            'chapter_google_accounts',
            { p_chapter_id: chapterId },
            withCount ? { count: 'exact' } : undefined,
          )
          .order('user_id', { ascending: true })
          .order('email', { ascending: true })
          .range(from, to),
      { pageSize: PAGE_SIZE },
    );
  }
}
