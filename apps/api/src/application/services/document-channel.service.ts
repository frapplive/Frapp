import { Injectable } from '@nestjs/common';
import { SystemPermissions } from '#domain/constants/permissions';
import { NotFoundError, isRefusal } from '#domain/errors/domain-error';
import type { ChatChannel } from '#domain/entities/chat.entity';
import { ChapterDocumentService } from './chapter-document.service';
import { ChannelAccessService } from './channel-access.service';

/** How many read a channel, and how many of them can't open a file (#8187). */
export interface DocumentChannelReach {
  members: number;
  cant_open: number;
}

/**
 * A file and a chat channel together (#8187): how many of the channel's
 * readers could open a file sent there, which the composer shows before the
 * member sends it. Sending a file changes no one's access to it, so this is
 * the warning, never a fix.
 */
@Injectable()
export class DocumentChannelService {
  constructor(
    private readonly documents: ChapterDocumentService,
    private readonly channelAccess: ChannelAccessService,
  ) {}

  /**
   * `GET /documents/{id}/channel-reach`: of everyone who reads `channelId`,
   * how many there are and how many can't open the file. The caller must see
   * the file and read the channel; either refused is a 404, so neither's
   * existence leaks. A reader can't open it when the file's own rule leaves
   * them out (`ChapterDocumentService.seersOf`), or when they don't hold
   * `members:view`, which every Documents route asks first.
   *
   * Reads a constant number of rows however many members the channel has:
   * the chapter's members, roles and groups resolved once
   * (`channelReaders`), and the folder lists once.
   */
  async reach(
    chapterId: string,
    userId: string,
    documentId: string,
    channelId: string,
  ): Promise<DocumentChannelReach> {
    const file = await this.documents.sendableDocument(
      documentId,
      chapterId,
      userId,
    );
    const channel = await this.readableChannel(chapterId, userId, channelId);
    // With groups, whatever the channel's lists name: the file's may name one.
    const readers = await this.channelAccess.channelReaders(
      channel,
      chapterId,
      false,
      true,
    );
    const seers = await this.documents.seersOf(chapterId, file, readers);
    const cantOpen = readers.filter(
      (reader) =>
        !seers.has(reader.user_id) ||
        !(
          reader.permissions.has(SystemPermissions.WILDCARD) ||
          reader.permissions.has(SystemPermissions.MEMBERS_VIEW)
        ),
    ).length;
    return { members: readers.length, cant_open: cantOpen };
  }

  /** The channel, when the caller reads it; a 404 otherwise. */
  private async readableChannel(
    chapterId: string,
    userId: string,
    channelId: string,
  ): Promise<ChatChannel> {
    try {
      return await this.channelAccess.assertChannelAccess(
        channelId,
        chapterId,
        userId,
        'read',
      );
    } catch (error) {
      if (isRefusal(error) && error.getStatus() === 403) {
        throw new NotFoundError('Channel not found');
      }
      throw error;
    }
  }
}
