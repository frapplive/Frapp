import { Module } from '@nestjs/common';
import { ScheduledWorkModule } from '../scheduled-work/scheduled-work.module';
import { GoogleDriveService } from '../../application/services/google-drive/google-drive.service';
import { GoogleDriveSyncService } from '../../application/services/google-drive/google-drive-sync.service';
import { GoogleDriveLinkFilingService } from '../../application/services/google-drive/google-drive-link-filing.service';
import { GoogleDriveLinkService } from '../../application/services/google-drive/google-drive-link.service';
import { GoogleDriveAccessService } from '../../application/services/google-drive/google-drive-access.service';
import { GoogleDriveAccessInputsService } from '../../application/services/google-drive/google-drive-access-inputs.service';
import { GoogleDriveAccessRunService } from '../../application/services/google-drive/google-drive-access-run.service';
import { GoogleDriveAccessSweepService } from '../../application/workers/google-drive-access-sweep.service';
import { GoogleDriveSyncSweepService } from '../../application/workers/google-drive-sync-sweep.service';
import { GoogleDriveController } from '../../interface/controllers/google-drive.controller';
import { GoogleDriveLinkController } from '../../interface/controllers/google-drive-link.controller';
import { SupabaseChapterDriveLinkRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-drive-link.repository';
import { SupabaseChapterDriveAccessRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-drive-access.repository';
import { SupabaseChapterDriveRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-drive.repository';
import { SupabaseRoleEmailRepository } from '../../infrastructure/supabase/repositories/supabase-role-email.repository';
import { SupabaseChapterDocumentRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-document.repository';
import { SupabaseChapterDocumentFolderRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-document-folder.repository';
import { GoogleDriveApiClient } from '../../infrastructure/google/google-drive-api.client';
import { SupabaseStorageService } from '../../infrastructure/storage/supabase-storage.service';
import { CHAPTER_DRIVE_REPOSITORY } from '#domain/repositories/chapter-drive.repository.interface';
import { CHAPTER_DRIVE_ACCESS_REPOSITORY } from '#domain/repositories/chapter-drive-access.repository.interface';
import { CHAPTER_DRIVE_LINK_REPOSITORY } from '#domain/repositories/chapter-drive-link.repository.interface';
import { CHAPTER_DOCUMENT_REPOSITORY } from '#domain/repositories/chapter-document.repository.interface';
import { CHAPTER_DOCUMENT_FOLDER_REPOSITORY } from '#domain/repositories/chapter-document-folder.repository.interface';
import { ROLE_EMAIL_REPOSITORY } from '#domain/repositories/role-email.repository.interface';
import { GOOGLE_DRIVE_API } from '#domain/adapters/google-drive.interface';
import { STORAGE_PROVIDER } from '#domain/adapters/storage.interface';
import { AuthModule } from '../auth/auth.module';
import { ChapterConfigModule } from '../chapter-config/chapter-config.module';
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { ChapterDocumentModule } from '../chapter-document/chapter-document.module';
import { ChapterModule } from '../chapter/chapter.module';
import { RbacModule } from '../rbac/rbac.module';

/**
 * A chapter's Google Drive folder, copied into Documents (#5157), who can open
 * it in Drive (#6598), and single Drive files added by link (#5434).
 */
@Module({
  // ChapterDocumentModule → ChapterDocumentService (who-can-see lists, a
  // held copy's open-up); ChannelAccessModule → who reads the channel a link
  // was posted in; ChapterModule and RbacModule → the guards.
  imports: [
    AuthModule,
    ChannelAccessModule,
    // ChapterAuditLogService
    ChapterConfigModule,
    ChapterDocumentModule,
    ChapterModule,
    RbacModule,
    // The every-minute jobs' shared "anything due?" read (#6061).
    ScheduledWorkModule,
  ],
  controllers: [GoogleDriveController, GoogleDriveLinkController],
  providers: [
    GoogleDriveService,
    GoogleDriveSyncService,
    GoogleDriveLinkService,
    GoogleDriveLinkFilingService,
    GoogleDriveSyncSweepService,
    GoogleDriveAccessService,
    GoogleDriveAccessInputsService,
    GoogleDriveAccessRunService,
    GoogleDriveAccessSweepService,
    {
      provide: CHAPTER_DRIVE_ACCESS_REPOSITORY,
      useClass: SupabaseChapterDriveAccessRepository,
    },
    { provide: ROLE_EMAIL_REPOSITORY, useClass: SupabaseRoleEmailRepository },
    {
      provide: CHAPTER_DRIVE_LINK_REPOSITORY,
      useClass: SupabaseChapterDriveLinkRepository,
    },
    {
      provide: CHAPTER_DRIVE_REPOSITORY,
      useClass: SupabaseChapterDriveRepository,
    },
    {
      provide: CHAPTER_DOCUMENT_REPOSITORY,
      useClass: SupabaseChapterDocumentRepository,
    },
    {
      provide: CHAPTER_DOCUMENT_FOLDER_REPOSITORY,
      useClass: SupabaseChapterDocumentFolderRepository,
    },
    // The key is read once, from the environment (`config/google-drive-config.ts`).
    { provide: GOOGLE_DRIVE_API, useFactory: () => new GoogleDriveApiClient() },
    { provide: STORAGE_PROVIDER, useClass: SupabaseStorageService },
  ],
})
export class GoogleDriveModule {}
