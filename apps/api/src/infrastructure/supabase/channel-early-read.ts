import { isUUID } from 'class-validator';
import type { EarlyRead } from './early-reads';
import { SupabaseChatChannelRepository } from './repositories/supabase-chat-channel.repository';
import { sharedReadKeys } from './shared-read-keys';

/**
 * The channel a `:id` route is about to check its caller against, for a write
 * whose own statement can only start once that check has passed.
 */
export const readChannelEarly: EarlyRead = async (
  supabase,
  { chapterId, params },
) => {
  const channelId = params.id;
  // `ParseUUIDPipe` answers this one, after the guards.
  if (typeof channelId !== 'string' || !isUUID(channelId)) return new Map();
  const channel = await new SupabaseChatChannelRepository(supabase).findById(
    channelId,
    chapterId,
  );
  return new Map([[sharedReadKeys.channel(chapterId, channelId), channel]]);
};
