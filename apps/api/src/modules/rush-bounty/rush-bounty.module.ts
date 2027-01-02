import { Module } from '@nestjs/common';
import { RushBountyService } from '../../application/services/rush-bounty.service';
import { RushBountyController } from '../../interface/controllers/rush-bounty.controller';
import { SupabaseRushBountyRepository } from '../../infrastructure/supabase/repositories/supabase-rush-bounty.repository';
import { RUSH_BOUNTY_REPOSITORY } from '#domain/repositories/rush-bounty.repository.interface';
import { AuthModule } from '../auth/auth.module';
import { NotificationModule } from '../notification/notification.module';
import { RbacModule } from '../rbac/rbac.module';

/**
 * The recruitment bounty board (#9507), apart from `RushModule` as the bid
 * vote is: it needs none of the pipeline's wiring.
 */
@Module({
  // AuthModule → USER_REPOSITORY, for members' names; NotificationModule →
  // the pushes and each member's time zone.
  imports: [AuthModule, NotificationModule, RbacModule],
  controllers: [RushBountyController],
  providers: [
    RushBountyService,
    { provide: RUSH_BOUNTY_REPOSITORY, useClass: SupabaseRushBountyRepository },
  ],
})
export class RushBountyModule {}
