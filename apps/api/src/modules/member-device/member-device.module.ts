import { Module } from '@nestjs/common';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { MemberDeviceController } from '../../interface/controllers/member-device.controller';
import { AuthModule } from '../auth/auth.module';

/**
 * Signed-in devices (#6564). `MemberDeviceService` lives in `AuthModule`,
 * because `AuthSyncInterceptor` records each session's device on every
 * request; this module only adds the routes.
 */
@Module({
  imports: [AuthModule],
  controllers: [MemberDeviceController],
  providers: [AuthSyncInterceptor],
})
export class MemberDeviceModule {}
