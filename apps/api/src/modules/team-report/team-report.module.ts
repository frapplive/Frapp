import { Module } from '@nestjs/common';
import { TeamReportService } from '../../application/services/team-report.service';
import { TeamReportController } from '../../interface/controllers/team-report.controller';
import { AuthSyncInterceptor } from '../../interface/interceptors/auth-sync.interceptor';
import { AuthModule } from '../auth/auth.module';

/** `AuthModule` → `AuthSyncInterceptor` keeps the reviewer's own row. */
@Module({
  imports: [AuthModule],
  controllers: [TeamReportController],
  providers: [AuthSyncInterceptor, TeamReportService],
})
export class TeamReportModule {}
