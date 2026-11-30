import { Module } from '@nestjs/common';
import { MeetingMinutesFileService } from '../../application/services/meeting-minutes-file.service';
import { MeetingMinutesFileController } from '../../interface/controllers/meeting-minutes-file.controller';
import { SupabaseMeetingMinutesFileRepository } from '../../infrastructure/supabase/repositories/supabase-meeting-minutes-file.repository';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { SupabaseStorageService } from '../../infrastructure/storage/supabase-storage.service';
import { MEETING_MINUTES_FILE_REPOSITORY } from '#domain/repositories/meeting-minutes-file.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { STORAGE_PROVIDER } from '#domain/adapters/storage.interface';
import { RbacModule } from '../rbac/rbac.module';
import { MeetingModule } from './meeting.module';

/**
 * A meeting's uploaded minutes (#6313). Its own module, so the hand-written
 * minutes (`MeetingModule`) load nothing of storage.
 */
@Module({
  // Who may read and edit which minutes.
  imports: [MeetingModule, RbacModule],
  controllers: [MeetingMinutesFileController],
  providers: [
    MeetingMinutesFileService,
    {
      provide: MEETING_MINUTES_FILE_REPOSITORY,
      useClass: SupabaseMeetingMinutesFileRepository,
    },
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    { provide: STORAGE_PROVIDER, useClass: SupabaseStorageService },
  ],
})
export class MeetingMinutesFileModule {}
