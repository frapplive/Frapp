import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

/**
 * Whether anybody ever got into a chapter (`IChapterRepository.wasUsed`,
 * #8873). Find your chapter asks it too, so what it calls "not on Frapp yet"
 * is exactly what starting that chapter may clear away. The signs are
 * `chapter_was_used`'s (`20261224180051`), which a council's invite emails
 * read as well (#9071).
 */
export async function chapterWasUsed(
  supabase: FrappSupabaseClient,
  chapterId: string,
): Promise<boolean> {
  const { data, error } = await supabase.rpc('chapter_was_used', {
    p_chapter_id: chapterId,
  });
  if (error) throw new SupabaseQueryError(error);
  return data;
}
