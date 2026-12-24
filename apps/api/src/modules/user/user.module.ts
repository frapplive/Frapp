import { Module } from '@nestjs/common';
import { UserService } from '../../application/services/user.service';
import { ContactEmailService } from '../../application/services/contact-email.service';
import { AlumniEmailService } from '../../application/services/alumni-email.service';
import { CONTACT_EMAIL_REPOSITORY } from '#domain/repositories/contact-email.repository.interface';
import { SupabaseContactEmailRepository } from '../../infrastructure/supabase/repositories/supabase-contact-email.repository';
import { EmailModule } from '../email/email.module';
import { DisplayNameLockService } from '../../application/services/display-name-lock.service';
import { ChapterAuditLogService } from '../../application/services/chapter-audit-log.service';
import { CHAPTER_AUDIT_LOG_REPOSITORY } from '#domain/repositories/chapter-audit-log.repository.interface';
import { SupabaseChapterAuditLogRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-audit-log.repository';
import { AccountDeletionService } from '../../application/services/account-deletion.service';
import { UserController } from '../../interface/controllers/user.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { AnalyticsModule } from '../analytics/analytics.module';
import { AuthModule } from '../auth/auth.module';
import { ChapterModule } from '../chapter/chapter.module';
import { RbacModule } from '../rbac/rbac.module';
import { ReportRetentionModule } from '../report-retention/report-retention.module';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { STORAGE_PROVIDER } from '#domain/adapters/storage.interface';
import { SupabaseStorageService } from '../../infrastructure/storage/supabase-storage.service';
import { AUTH_ADMIN_PROVIDER } from '#domain/adapters/auth-admin.interface';
import { SupabaseAuthAdminService } from '../../infrastructure/supabase/supabase-auth-admin.service';
import { ProfilePhotoModule } from '../profile-photo/profile-photo.module';
import { ChatModule } from '../chat/chat.module';
import { ChannelCacheModule } from '../channel-cache/channel-cache.module';
import { CHAT_CHANNEL_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import { SupabaseChatChannelRepository } from '../../infrastructure/supabase/repositories/supabase-chat-channel.repository';

@Module({
  imports: [
    AnalyticsModule,
    AuthModule,
    ChapterModule,
    // The emails a person adds, and the codes that prove them (#8944).
    EmailModule,
    RbacModule,
    // Account deletion sweeps the departing member's chapters' report exports
    // alongside their profile photos (spec/behavior/data-retention.md).
    ReportRetentionModule,
    ProfilePhotoModule,
    // `ChatAttachmentService`: deletion discards the uploads of the scheduled
    // messages `anonymize_user`'s cascade takes (#5017).
    ChatModule,
    // `AccountDeletionService` evicts channels whose access lists it strips (#8451).
    ChannelCacheModule,
  ],
  controllers: [UserController],
  providers: [
    UserService,
    ContactEmailService,
    AlumniEmailService,
    {
      provide: CONTACT_EMAIL_REPOSITORY,
      useClass: SupabaseContactEmailRepository,
    },
    // #5801: whether a member's own rename is locked, and its audit line.
    // `CHAPTER_REPOSITORY` and `ROLE_REPOSITORY` come from `ChapterModule`.
    DisplayNameLockService,
    ChapterAuditLogService,
    {
      provide: CHAPTER_AUDIT_LOG_REPOSITORY,
      useClass: SupabaseChapterAuditLogRepository,
    },
    AccountDeletionService,
    AuthSyncInterceptor,
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    { provide: STORAGE_PROVIDER, useClass: SupabaseStorageService },
    { provide: AUTH_ADMIN_PROVIDER, useClass: SupabaseAuthAdminService },
    // `AccountDeletionService` strips `user:<id>` from channel access lists
    // before `anonymize_user` deletes the memberships (#8451).
    {
      provide: CHAT_CHANNEL_REPOSITORY,
      useClass: SupabaseChatChannelRepository,
    },
  ],
  // `BootstrapModule` reads the profile and What's new from it (#4709).
  exports: [UserService],
})
export class UserModule {}
