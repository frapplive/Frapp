import { Module } from '@nestjs/common';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { AuthModule } from '../auth/auth.module';
import { ChapterConfigModule } from '../chapter-config/chapter-config.module';
import { MemberModule } from '../member/member.module';
import { RbacModule } from '../rbac/rbac.module';
import { ReleaseRingService } from '../../application/services/release-ring.service';
import { MemberReleaseRingService } from '../../application/services/member-release-ring.service';
import { MemberReleaseRingController } from '../../interface/controllers/member-release-ring.controller';
import { ReleaseRingController } from '../../interface/controllers/release-ring.controller';
import { SupabaseReleaseRingRepository } from '../../infrastructure/supabase/repositories/supabase-release-ring.repository';
import { RELEASE_RING_REPOSITORY } from '#domain/repositories/release-ring.repository.interface';

/** Release rings (#7336): which build of the apps each person gets. */
@Module({
  // `AuthSyncInterceptor` resolves the caller on this chapter-less route; it
  // needs `AuthService`, `TimeZoneSyncService` and `AppSeenService`.
  // The officer's routes need a member's reach (`MemberModule`), the audit
  // log (`ChapterConfigModule`) and the permission guards (`RbacModule`).
  imports: [AuthModule, ChapterConfigModule, MemberModule, RbacModule],
  controllers: [ReleaseRingController, MemberReleaseRingController],
  providers: [
    ReleaseRingService,
    MemberReleaseRingService,
    AuthSyncInterceptor,
    {
      provide: RELEASE_RING_REPOSITORY,
      useClass: SupabaseReleaseRingRepository,
    },
  ],
  exports: [ReleaseRingService],
})
export class ReleaseRingModule {}
