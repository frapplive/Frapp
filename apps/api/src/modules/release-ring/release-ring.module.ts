import { Module } from '@nestjs/common';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { AuthModule } from '../auth/auth.module';
import { ReleaseRingService } from '../../application/services/release-ring.service';
import { ReleaseRingController } from '../../interface/controllers/release-ring.controller';
import { SupabaseReleaseRingRepository } from '../../infrastructure/supabase/repositories/supabase-release-ring.repository';
import { RELEASE_RING_REPOSITORY } from '#domain/repositories/release-ring.repository.interface';

/** Release rings (#7336): which build of the apps each person gets. */
@Module({
  // `AuthSyncInterceptor` resolves the caller on this chapter-less route; it
  // needs `AuthService`, `TimeZoneSyncService` and `AppSeenService`.
  imports: [AuthModule],
  controllers: [ReleaseRingController],
  providers: [
    ReleaseRingService,
    AuthSyncInterceptor,
    {
      provide: RELEASE_RING_REPOSITORY,
      useClass: SupabaseReleaseRingRepository,
    },
  ],
  exports: [ReleaseRingService],
})
export class ReleaseRingModule {}
