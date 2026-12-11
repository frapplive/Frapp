import { Inject, Injectable } from '@nestjs/common';
import type {
  IResourcesOneTripReader,
  OneTripDocuments,
  OneTripDocumentsQuery,
  OneTripFolder,
} from '#domain/repositories/resources-one-trip-reader.interface';
import { SUPABASE_CLIENT } from '../supabase/supabase.provider';
import type { FrappSupabaseClient } from '../supabase/database.types';
import { SupabaseQueryError } from '../supabase/supabase-query-error';
import { noteReadPath } from '../observability/request-trips';
import {
  documentsListArgs,
  readDocumentsAnswer,
  readFoldersAnswer,
} from './resources-one-trip-answer';

/**
 * Way A (#7606, PROOF ONLY): each Resources read is one `.rpc()` call, a SQL
 * function that decides who sees what and answers the whole list. The path
 * every other API read already takes (PostgREST over HTTPS, service role).
 */
@Injectable()
export class SupabaseRpcResourcesReader implements IResourcesOneTripReader {
  readonly path = 'a' as const;

  constructor(
    @Inject(SUPABASE_CLIENT) private readonly supabase: FrappSupabaseClient,
  ) {}

  async listDocuments(
    chapterId: string,
    userId: string,
    query: OneTripDocumentsQuery,
  ): Promise<OneTripDocuments> {
    noteReadPath(this.path);
    const [
      p_chapter_id,
      p_user_id,
      p_by_folder,
      p_folder,
      p_title_pattern,
      p_with_minutes,
    ] = documentsListArgs(chapterId, userId, query);
    const { data, error } = await this.supabase.rpc('documents_list_for', {
      p_chapter_id,
      p_user_id,
      p_by_folder,
      // Sent as nulls: PostgREST takes a missing argument only when the
      // function gives it a default.
      p_folder,
      p_title_pattern,
      p_with_minutes,
    });
    if (error) throw new SupabaseQueryError(error);
    return readDocumentsAnswer(data);
  }

  async listFolders(
    chapterId: string,
    userId: string,
  ): Promise<OneTripFolder[]> {
    noteReadPath(this.path);
    const { data, error } = await this.supabase.rpc('document_folders_for', {
      p_chapter_id: chapterId,
      p_user_id: userId,
    });
    if (error) throw new SupabaseQueryError(error);
    return readFoldersAnswer(data);
  }
}
