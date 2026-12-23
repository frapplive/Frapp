import type { FrappSupabaseClient } from '../database.types';
import { SupabaseQueryError } from '../supabase-query-error';

/**
 * Whether anybody ever got into a chapter (`IChapterRepository.wasUsed`,
 * #8873). Find your chapter asks it too, so what it calls "not on Frapp yet"
 * is exactly what starting that chapter may clear away.
 *
 * Three signs, because any one can be missing from a real chapter: the only
 * member may have deleted their account, and the welcome post and the
 * milestone are each written best-effort just after the founder gets in.
 */
export async function chapterWasUsed(
  supabase: FrappSupabaseClient,
  chapterId: string,
): Promise<boolean> {
  const signs = await Promise.all([
    supabase.from('members').select('id').eq('chapter_id', chapterId).limit(1),
    supabase
      .from('chapter_activation_milestones')
      .select('id')
      .eq('chapter_id', chapterId)
      .limit(1),
    supabase
      .from('chat_messages')
      .select(
        'id, chat_channels!chat_messages_channel_id_fkey!inner(chapter_id)',
      )
      .eq('chat_channels.chapter_id', chapterId)
      .limit(1),
  ]);
  return signs.some(({ data, error }) => {
    if (error) throw new SupabaseQueryError(error);
    return data.length > 0;
  });
}
