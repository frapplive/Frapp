import { Module } from '@nestjs/common';
import { StudyHoursService } from '../../application/services/study-hours.service';
import { StudyTimerService } from '../../application/services/study-timer.service';
import { StudyHoursController } from '../../interface/controllers/study-hours.controller';
import { StudySessionController } from '../../interface/controllers/study-session.controller';
import { StudyZoneController } from '../../interface/controllers/study-zone.controller';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { SupabaseSemesterArchiveRepository } from '../../infrastructure/supabase/repositories/supabase-semester-archive.repository';
import { SupabaseStudyHoursRepository } from '../../infrastructure/supabase/repositories/supabase-study-hours.repository';
import { SupabaseStudySessionRepository } from '../../infrastructure/supabase/repositories/supabase-study-session.repository';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { SEMESTER_ARCHIVE_REPOSITORY } from '#domain/repositories/semester-archive.repository.interface';
import {
  STUDY_HOURS_REPOSITORY,
  STUDY_SESSION_REPOSITORY,
} from '#domain/repositories/study.repository.interface';
import { AuthModule } from '../auth/auth.module';
import { NotificationModule } from '../notification/notification.module';
import { RbacModule } from '../rbac/rbac.module';

/**
 * Study hours (#8758). `RbacModule` keeps alumni off the timer and says who
 * may take a session off; `AuthModule` has `USER_REPOSITORY`, for names;
 * `NotificationModule` tells a member their hours were set.
 */
@Module({
  imports: [AuthModule, NotificationModule, RbacModule],
  controllers: [
    StudyHoursController,
    StudySessionController,
    // Retired routes, kept only for the mobile builds already in the stores.
    StudyZoneController,
  ],
  providers: [
    StudyHoursService,
    StudyTimerService,
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    {
      provide: SEMESTER_ARCHIVE_REPOSITORY,
      useClass: SupabaseSemesterArchiveRepository,
    },
    { provide: STUDY_HOURS_REPOSITORY, useClass: SupabaseStudyHoursRepository },
    {
      provide: STUDY_SESSION_REPOSITORY,
      useClass: SupabaseStudySessionRepository,
    },
  ],
  // Activity's standing and recap, and Ask, read a member's own hours.
  exports: [StudyHoursService],
})
export class StudyModule {}
