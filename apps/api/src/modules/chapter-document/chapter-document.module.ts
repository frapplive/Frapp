import { Module } from '@nestjs/common';
import { ChapterDocumentService } from '../../application/services/chapter-document.service';
import { ChapterDocumentController } from '../../interface/controllers/chapter-document.controller';
import { SupabaseChapterDocumentRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-document.repository';
import { SupabaseChapterDocumentFolderRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-document-folder.repository';
import { CHAPTER_DOCUMENT_REPOSITORY } from '#domain/repositories/chapter-document.repository.interface';
import { CHAPTER_DOCUMENT_FOLDER_REPOSITORY } from '#domain/repositories/chapter-document-folder.repository.interface';
import { SupabaseChapterDocumentStarRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-document-star.repository';
import { CHAPTER_DOCUMENT_STAR_REPOSITORY } from '#domain/repositories/chapter-document-star.repository.interface';
import { ChapterDocumentTypeService } from '../../application/services/chapter-document-type.service';
import { SupabaseChapterDocumentTypeRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-document-type.repository';
import { CHAPTER_DOCUMENT_TYPE_REPOSITORY } from '#domain/repositories/chapter-document-type.repository.interface';
import { STORAGE_PROVIDER } from '#domain/adapters/storage.interface';
import { SupabaseStorageService } from '../../infrastructure/storage/supabase-storage.service';
import { ChannelAccessListService } from '../../application/services/channel-access-list.service';
import { SupabaseChatCategoryRepository } from '../../infrastructure/supabase/repositories/supabase-chat-category.repository';
import { CHAT_CATEGORY_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import { MinutesDocumentService } from '../../application/services/minutes-document.service';
import { MinutesDocumentSweepService } from '../../application/workers/minutes-document-sweep.service';
import { ChapterModule } from '../chapter/chapter.module';
import { EventModule } from '../event/event.module';
import { MeetingModule } from '../meeting/meeting.module';
import { RbacModule } from '../rbac/rbac.module';
import { ChatModule } from '../chat/chat.module';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { DocumentChannelService } from '../../application/services/document-channel.service';
import {
  RESOURCES_ONE_TRIP_READER,
  type IResourcesOneTripReader,
} from '#domain/repositories/resources-one-trip-reader.interface';
import { SupabaseRpcResourcesReader } from '../../infrastructure/resources/supabase-rpc-resources.reader';
import {
  PgResourcesReader,
  RESOURCES_DATABASE_URL_ENV,
} from '../../infrastructure/resources/pg-resources.reader';
import { resourcesReadPath } from '../../infrastructure/resources/resources-read-path';

@Module({
  // Who can see (#3642 piece 1) checks lists as a chat channel's are:
  // ChapterModule → the role, tier, group and member repositories that
  // ChannelAccessListService reads; RbacModule → RbacService for the viewer's
  // entries and rank. The category repository is only for that service's
  // channel-category check, which Documents never calls.
  // MeetingModule → MeetingService: a row that files a meeting's minutes
  // (#5949) is seen by the meeting's own rule, and filed when they post.
  // MeetingModule imports nothing of Documents, so there is no cycle.
  // EventModule → EventService: whoever an event invites opens a file
  // uploaded to it (#7974). It imports nothing of Documents either.
  // ChatModule → ChatService and ChannelAccessModule → ChannelAccessService:
  // a file is sent to a channel as a message, and its reach counts the
  // channel's readers (#8187). Neither imports anything of Documents.
  imports: [
    ChapterModule,
    RbacModule,
    MeetingModule,
    EventModule,
    ChatModule,
    ChannelAccessModule,
  ],
  controllers: [ChapterDocumentController],
  providers: [
    ChapterDocumentService,
    ChapterDocumentTypeService,
    DocumentChannelService,
    MinutesDocumentService,
    MinutesDocumentSweepService,
    {
      provide: CHAPTER_DOCUMENT_REPOSITORY,
      useClass: SupabaseChapterDocumentRepository,
    },
    {
      provide: CHAPTER_DOCUMENT_FOLDER_REPOSITORY,
      useClass: SupabaseChapterDocumentFolderRepository,
    },
    {
      provide: CHAPTER_DOCUMENT_STAR_REPOSITORY,
      useClass: SupabaseChapterDocumentStarRepository,
    },
    {
      provide: CHAPTER_DOCUMENT_TYPE_REPOSITORY,
      useClass: SupabaseChapterDocumentTypeRepository,
    },
    { provide: STORAGE_PROVIDER, useClass: SupabaseStorageService },
    // #7606, PROOF ONLY: which way the two Resources reads go. Today's path
    // unless `RESOURCES_READ_PATH` is `a` or `b`.
    SupabaseRpcResourcesReader,
    PgResourcesReader,
    {
      provide: RESOURCES_ONE_TRIP_READER,
      inject: [SupabaseRpcResourcesReader, PgResourcesReader],
      useFactory: (
        wayA: SupabaseRpcResourcesReader,
        wayB: PgResourcesReader,
      ): IResourcesOneTripReader | null => {
        const path = resourcesReadPath(process.env.RESOURCES_READ_PATH);
        // Way B without its connection string would fail every caller of
        // these reads (uploads, stars, the bootstrap), so the API refuses to
        // start instead, and the deploy's health check catches it.
        if (path === 'b' && !process.env[RESOURCES_DATABASE_URL_ENV]) {
          throw new Error(
            `RESOURCES_READ_PATH=b needs ${RESOURCES_DATABASE_URL_ENV}`,
          );
        }
        return path === 'a' ? wayA : path === 'b' ? wayB : null;
      },
    },
    ChannelAccessListService,
    {
      provide: CHAT_CATEGORY_REPOSITORY,
      useClass: SupabaseChatCategoryRepository,
    },
  ],
  // `BootstrapModule` reads the document list from it (#4709).
  exports: [ChapterDocumentService],
})
export class ChapterDocumentModule {}
