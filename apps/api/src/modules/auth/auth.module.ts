import { Module } from '@nestjs/common';
import { AuthService } from '../../application/services/auth.service';
import { LegalAcceptanceService } from '../../application/services/legal-acceptance.service';
import { SupabaseUserRepository } from '../../infrastructure/supabase/repositories/supabase-user.repository';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import { TimeZoneSyncService } from '../../application/services/time-zone-sync.service';
import { SupabaseUserSettingsRepository } from '../../infrastructure/supabase/repositories/supabase-user-settings.repository';
import { USER_SETTINGS_REPOSITORY } from '#domain/repositories/notification.repository.interface';
import { AppSeenService } from '../../application/services/app-seen.service';
import { SupabaseMemberAppSeenRepository } from '../../infrastructure/supabase/repositories/supabase-member-app-seen.repository';
import { MEMBER_APP_SEEN_REPOSITORY } from '#domain/repositories/member-app-seen.repository.interface';
import { MemberDeviceService } from '../../application/services/member-device.service';
import { SupabaseMemberDeviceRepository } from '../../infrastructure/supabase/repositories/supabase-member-device.repository';
import { MEMBER_DEVICE_REPOSITORY } from '#domain/repositories/member-device.repository.interface';

@Module({
  providers: [
    AuthService,
    // Lives beside USER_REPOSITORY because it is a rule about the user row.
    // Chapter onboarding, invite redemption and the user controller all
    // import AuthModule already, and all three inject it (#2302).
    LegalAcceptanceService,
    { provide: USER_REPOSITORY, useClass: SupabaseUserRepository },
    // Every module that uses `AuthSyncInterceptor` imports this one, and the
    // interceptor records the caller's `x-time-zone` through the first and
    // which app it is through the second (#6611).
    TimeZoneSyncService,
    {
      provide: USER_SETTINGS_REPOSITORY,
      useClass: SupabaseUserSettingsRepository,
    },
    AppSeenService,
    {
      provide: MEMBER_APP_SEEN_REPOSITORY,
      useClass: SupabaseMemberAppSeenRepository,
    },
    // The interceptor also records which signed-in device each session is,
    // and Signed-in devices reads and ends them (#6564).
    MemberDeviceService,
    {
      provide: MEMBER_DEVICE_REPOSITORY,
      useClass: SupabaseMemberDeviceRepository,
    },
  ],
  exports: [
    AuthService,
    LegalAcceptanceService,
    USER_REPOSITORY,
    TimeZoneSyncService,
    AppSeenService,
    MemberDeviceService,
  ],
})
export class AuthModule {}
