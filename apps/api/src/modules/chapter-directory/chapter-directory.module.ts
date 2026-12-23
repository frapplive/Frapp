import { Module } from '@nestjs/common';
import { ChapterDirectoryService } from '../../application/services/chapter-directory.service';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { ChapterDirectoryController } from '../../interface/controllers/chapter-directory.controller';
import { CHAPTER_DIRECTORY_REPOSITORY } from '#domain/repositories/chapter-directory.repository.interface';
import { SupabaseChapterDirectoryRepository } from '../../infrastructure/supabase/repositories/supabase-chapter-directory.repository';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [ChapterDirectoryController],
  providers: [
    AuthSyncInterceptor,
    ChapterDirectoryService,
    {
      provide: CHAPTER_DIRECTORY_REPOSITORY,
      useClass: SupabaseChapterDirectoryRepository,
    },
  ],
})
export class ChapterDirectoryModule {}
