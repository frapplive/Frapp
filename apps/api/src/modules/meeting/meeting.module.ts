import { Module } from '@nestjs/common';
import { MeetingService } from '../../application/services/meeting.service';
import { MeetingController } from '../../interface/controllers/meeting.controller';
import { SupabaseMeetingRepository } from '../../infrastructure/supabase/repositories/supabase-meeting.repository';
import { SupabaseAttendanceRepository } from '../../infrastructure/supabase/repositories/supabase-attendance.repository';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { MEETING_REPOSITORY } from '#domain/repositories/meeting.repository.interface';
import { ATTENDANCE_REPOSITORY } from '#domain/repositories/attendance.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { EventModule } from '../event/event.module';
import { RbacModule } from '../rbac/rbac.module';
import { NotificationModule } from '../notification/notification.module';
import { ChatModule } from '../chat/chat.module';
import { SupabaseChapterDocumentRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-document.repository';
import { SupabaseChapterDocumentFolderRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-document-folder.repository';
import { CHAPTER_DOCUMENT_REPOSITORY } from '#domain/repositories/chapter-document.repository.interface';
import { CHAPTER_DOCUMENT_FOLDER_REPOSITORY } from '#domain/repositories/chapter-document-folder.repository.interface';

@Module({
  // EventModule → EventService: the event read rule decides who reads the
  // minutes, and a meeting with no event gets one through it.
  // ChatModule → ChatCardService: posted minutes sent to a channel (#7285) go
  // through the channel's own send. ChatModule imports nothing of Meetings
  // (EventModule already reaches it), so there is no cycle.
  imports: [EventModule, RbacModule, NotificationModule, ChatModule],
  controllers: [MeetingController],
  providers: [
    MeetingService,
    { provide: MEETING_REPOSITORY, useClass: SupabaseMeetingRepository },
    { provide: ATTENDANCE_REPOSITORY, useClass: SupabaseAttendanceRepository },
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    // Who reads posted minutes is the invite AND the Documents folder they
    // are filed in (#7889): the rows and folders are read through their
    // repositories, never `ChapterDocumentService`, which reads minutes
    // through this module and would make a cycle.
    {
      provide: CHAPTER_DOCUMENT_REPOSITORY,
      useClass: SupabaseChapterDocumentRepository,
    },
    {
      provide: CHAPTER_DOCUMENT_FOLDER_REPOSITORY,
      useClass: SupabaseChapterDocumentFolderRepository,
    },
  ],
  // `canRead` is the one read rule for minutes; suggestions and the AI index
  // that point at minutes ask it rather than restating it.
  exports: [MeetingService],
})
export class MeetingModule {}
