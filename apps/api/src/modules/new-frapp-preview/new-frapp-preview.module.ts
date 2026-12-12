import { Module } from '@nestjs/common';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { AuthModule } from '../auth/auth.module';
import { NewFrappPreviewService } from '../../application/services/new-frapp-preview.service';
import { NewFrappPreviewController } from '../../interface/controllers/new-frapp-preview.controller';
import { SupabaseNewFrappPreviewRepository } from '../../infrastructure/supabase/repositories/supabase-new-frapp-preview.repository';
import { NEW_FRAPP_PREVIEW_REPOSITORY } from '#domain/repositories/new-frapp-preview.repository.interface';

/**
 * The new Frapp preview switch (#6443): each account's switch and
 * the route that reads and sets it. Removed at the cutover sweep (#6440).
 */
@Module({
  // `AuthSyncInterceptor` resolves the caller on these chapter-less routes; it
  // needs `AuthService`, `TimeZoneSyncService` and `AppSeenService`.
  imports: [AuthModule],
  controllers: [NewFrappPreviewController],
  providers: [
    NewFrappPreviewService,
    AuthSyncInterceptor,
    {
      provide: NEW_FRAPP_PREVIEW_REPOSITORY,
      useClass: SupabaseNewFrappPreviewRepository,
    },
  ],
  exports: [NewFrappPreviewService],
})
export class NewFrappPreviewModule {}
