import { Module } from '@nestjs/common';
import { ChapterSetupService } from '../../application/services/chapter-setup.service';
import { ChapterSetupController } from '../../interface/controllers/chapter-setup.controller';
import { SupabaseAffiliationRepository } from '../../infrastructure/supabase/repositories/supabase-affiliation.repository';
import { SupabaseInviteRepository } from '../../infrastructure/supabase/repositories/supabase-invite.repository';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { SupabaseRoleRepository } from '../../infrastructure/supabase/repositories/supabase-role.repository';
import { SupabaseRoleTierRepository } from '../../infrastructure/supabase/repositories/supabase-role-tier.repository';
import { AFFILIATION_REPOSITORY } from '#domain/repositories/affiliation.repository.interface';
import { INVITE_REPOSITORY } from '#domain/repositories/invite.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import { ROLE_TIER_REPOSITORY } from '#domain/repositories/role-tier.repository.interface';
import { ChapterModule } from '../chapter/chapter.module';
import { ChapterDocumentModule } from '../chapter-document/chapter-document.module';
import { EventModule } from '../event/event.module';
import { RbacModule } from '../rbac/rbac.module';

/**
 * The officer setup checklist's read (#6563). The five repositories are
 * stateless counts; events and documents go through their services, so
 * their own access rules decide what a line may name.
 */
@Module({
  imports: [RbacModule, ChapterModule, ChapterDocumentModule, EventModule],
  controllers: [ChapterSetupController],
  providers: [
    ChapterSetupService,
    {
      provide: AFFILIATION_REPOSITORY,
      useClass: SupabaseAffiliationRepository,
    },
    { provide: INVITE_REPOSITORY, useClass: SupabaseInviteRepository },
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    { provide: ROLE_REPOSITORY, useClass: SupabaseRoleRepository },
    { provide: ROLE_TIER_REPOSITORY, useClass: SupabaseRoleTierRepository },
  ],
})
export class ChapterSetupModule {}
