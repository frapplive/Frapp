import { Injectable } from '@nestjs/common';
import { ChatChannelListService } from './chat-channel-list.service';

/**
 * The two channel reads Ask's conversation tools need (#4900), and nothing
 * else of chat.
 *
 * A tool that answers a question must not send a message or mark a channel
 * read (`spec/behavior/ai.md` § Asking from a channel), and the tools' own
 * spec refuses an import of a chat service that can
 * (`test/helpers/chat-writers.ts`). A tool holds this class rather than
 * `ChatChannelListService`, which also serves each channel's latest message, so
 * the only things it can ask chat for are the member's channels and their
 * unread counts.
 *
 * `unreadCounts` is the method `GET /v1/channels/unread` calls. `list` is
 * `getChannels`, which `GET /v1/channels` does not call: the route calls
 * `getChannelList`, the same channels with one more lookup for which direct
 * messages the member hid. No tool reads a direct message, so that lookup
 * would be paid for and thrown away.
 */
@Injectable()
export class ChatChannelReadsService {
  constructor(private readonly channels: ChatChannelListService) {}

  /** The channels this member can open, as their channel list has them. */
  list(
    chapterId: string,
    userId: string,
  ): ReturnType<ChatChannelListService['getChannels']> {
    return this.channels.getChannels(chapterId, userId);
  }

  /** This member's unread counts, per channel. Marks nothing read. */
  unreadCounts(
    chapterId: string,
    userId: string,
  ): ReturnType<ChatChannelListService['getUnreadCounts']> {
    return this.channels.getUnreadCounts(chapterId, userId);
  }
}
