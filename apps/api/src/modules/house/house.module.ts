import { Module } from '@nestjs/common';
import { HouseService } from '../../application/services/house.service';
import { HouseController } from '../../interface/controllers/house.controller';
import { SupabasePledgeClassRepository } from '../../infrastructure/supabase/repositories/supabase-pledge-class.repository';
import { SupabaseInviteRepository } from '../../infrastructure/supabase/repositories/supabase-invite.repository';
import { PLEDGE_CLASS_REPOSITORY } from '#domain/repositories/pledge-class.repository.interface';
import { INVITE_REPOSITORY } from '#domain/repositories/invite.repository.interface';
import { RbacModule } from '../rbac/rbac.module';
import { ChapterModule } from '../chapter/chapter.module';
import { MemberModule } from '../member/member.module';

/**
 * The house of rooms' read (#6559). MemberModule → `MemberService`, the
 * member read with signed photos and the Alumni role; RbacModule and
 * ChapterModule → the guards. The two repositories are stateless reads.
 */
@Module({
  imports: [RbacModule, ChapterModule, MemberModule],
  controllers: [HouseController],
  providers: [
    HouseService,
    {
      provide: PLEDGE_CLASS_REPOSITORY,
      useClass: SupabasePledgeClassRepository,
    },
    { provide: INVITE_REPOSITORY, useClass: SupabaseInviteRepository },
  ],
  // InviteCardModule draws the house on a live invite's card (#6560).
  exports: [HouseService],
})
export class HouseModule {}
