import { Module } from '@nestjs/common';
import { EmailCodeService } from '../../application/services/email-code.service';
import { RoleEmailService } from '../../application/services/role-email.service';
import { PresidencyController } from '../../interface/controllers/presidency.controller';
import { RoleEmailController } from '../../interface/controllers/role-email.controller';
import { SupabaseChapterDriveAccessRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-drive-access.repository';
import { SupabaseChapterDriveRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-drive.repository';
import { SupabaseContactEmailRepository } from '../../infrastructure/supabase/repositories/supabase-contact-email.repository';
import { SupabaseRoleEmailRepository } from '../../infrastructure/supabase/repositories/supabase-role-email.repository';
import { CHAPTER_DRIVE_ACCESS_REPOSITORY } from '#domain/repositories/chapter-drive-access.repository.interface';
import { CHAPTER_DRIVE_REPOSITORY } from '#domain/repositories/chapter-drive.repository.interface';
import { CONTACT_EMAIL_REPOSITORY } from '#domain/repositories/contact-email.repository.interface';
import { ROLE_EMAIL_REPOSITORY } from '#domain/repositories/role-email.repository.interface';
import { AuthModule } from '../auth/auth.module';
import { ChapterConfigModule } from '../chapter-config/chapter-config.module';
import { ChapterModule } from '../chapter/chapter.module';
import { EmailModule } from '../email/email.module';
import { NotificationModule } from '../notification/notification.module';
import { RbacModule } from '../rbac/rbac.module';

/**
 * The email a role keeps when its officer changes (#6598), and the presidency's
 * own routes, which tell the new President about it. They are not in
 * `RbacModule`: notifications import it, through who reads a channel.
 */
@Module({
  imports: [
    AuthModule,
    ChapterModule,
    // ChapterAuditLogService
    ChapterConfigModule,
    EmailModule,
    NotificationModule,
    RbacModule,
  ],
  controllers: [RoleEmailController, PresidencyController],
  providers: [
    RoleEmailService,
    EmailCodeService,
    { provide: ROLE_EMAIL_REPOSITORY, useClass: SupabaseRoleEmailRepository },
    {
      provide: CONTACT_EMAIL_REPOSITORY,
      useClass: SupabaseContactEmailRepository,
    },
    {
      provide: CHAPTER_DRIVE_REPOSITORY,
      useClass: SupabaseChapterDriveRepository,
    },
    {
      provide: CHAPTER_DRIVE_ACCESS_REPOSITORY,
      useClass: SupabaseChapterDriveAccessRepository,
    },
  ],
  // `MemberService` and `InviteService` tell whoever they give a role that
  // keeps an email.
  exports: [RoleEmailService],
})
export class RoleEmailModule {}
