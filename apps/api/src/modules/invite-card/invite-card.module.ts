import { Module } from '@nestjs/common';
import { InviteCardService } from '../../application/services/invite-card.service';
import { InviteDetailsController } from '../../interface/controllers/invite-details.controller';
import { SupabaseUserRepository } from '../../infrastructure/supabase/repositories/supabase-user.repository';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { SupabaseRoleRepository } from '../../infrastructure/supabase/repositories/supabase-role.repository';
import { SupabaseRoleTierRepository } from '../../infrastructure/supabase/repositories/supabase-role-tier.repository';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import { ROLE_TIER_REPOSITORY } from '#domain/repositories/role-tier.repository.interface';
import { InviteModule } from '../invite/invite.module';
import { HouseModule } from '../house/house.module';
import { ProfilePhotoModule } from '../profile-photo/profile-photo.module';

/**
 * The invite routes that need no account (#5625), and the card they draw
 * with its sharer and house (#6560). Its own module because the card needs
 * both `InviteService` (InviteModule) and `HouseService` (HouseModule), and
 * InviteModule can't import HouseModule: HouseModule reaches InviteModule
 * through MemberModule. The four repositories are stateless reads for the
 * sharer's name and office.
 */
@Module({
  imports: [InviteModule, HouseModule, ProfilePhotoModule],
  controllers: [InviteDetailsController],
  providers: [
    InviteCardService,
    { provide: USER_REPOSITORY, useClass: SupabaseUserRepository },
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    { provide: ROLE_REPOSITORY, useClass: SupabaseRoleRepository },
    { provide: ROLE_TIER_REPOSITORY, useClass: SupabaseRoleTierRepository },
  ],
  // The bid page draws the same house and extender (#6561, RushModule).
  exports: [InviteCardService],
})
export class InviteCardModule {}
