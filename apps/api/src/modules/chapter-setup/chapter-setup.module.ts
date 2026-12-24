import { Module } from '@nestjs/common';
import { ChapterSetupService } from '../../application/services/chapter-setup.service';
import { ChapterSetupController } from '../../interface/controllers/chapter-setup.controller';
import { SupabaseAffiliationRepository } from '../../infrastructure/supabase/repositories/supabase-affiliation.repository';
import { SupabaseCouncilChapterInviteRepository } from '../../infrastructure/supabase/repositories/supabase-council-chapter-invite.repository';
import { SupabaseCouncilSchoolShareRepository } from '../../infrastructure/supabase/repositories/supabase-council-school-share.repository';
import { SupabaseInterestFormRepository } from '../../infrastructure/supabase/repositories/supabase-interest-form.repository';
import { SupabaseInviteRepository } from '../../infrastructure/supabase/repositories/supabase-invite.repository';
import { SupabaseMemberRepository } from '../../infrastructure/supabase/repositories/supabase-member.repository';
import { SupabasePnmRepository } from '../../infrastructure/supabase/repositories/supabase-pnm.repository';
import { SupabaseRoleRepository } from '../../infrastructure/supabase/repositories/supabase-role.repository';
import { SupabaseRoleTierRepository } from '../../infrastructure/supabase/repositories/supabase-role-tier.repository';
import { AFFILIATION_REPOSITORY } from '#domain/repositories/affiliation.repository.interface';
import { COUNCIL_CHAPTER_INVITE_REPOSITORY } from '#domain/repositories/council-chapter-invite.repository.interface';
import { COUNCIL_SCHOOL_SHARE_REPOSITORY } from '#domain/repositories/council-school-share.repository.interface';
import { INTEREST_FORM_REPOSITORY } from '#domain/repositories/interest-form.repository.interface';
import { INVITE_REPOSITORY } from '#domain/repositories/invite.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import { PNM_REPOSITORY } from '#domain/repositories/pnm.repository.interface';
import { ROLE_REPOSITORY } from '#domain/repositories/role.repository.interface';
import { ROLE_TIER_REPOSITORY } from '#domain/repositories/role-tier.repository.interface';
import { ChapterModule } from '../chapter/chapter.module';
import { ChapterDocumentModule } from '../chapter-document/chapter-document.module';
import { EventModule } from '../event/event.module';
import { RbacModule } from '../rbac/rbac.module';

/**
 * The officer setup checklist's read (#6563). The repositories provided
 * here are stateless counts; events and documents go through their services, so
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
    {
      provide: COUNCIL_CHAPTER_INVITE_REPOSITORY,
      useClass: SupabaseCouncilChapterInviteRepository,
    },
    {
      provide: COUNCIL_SCHOOL_SHARE_REPOSITORY,
      useClass: SupabaseCouncilSchoolShareRepository,
    },
    {
      provide: INTEREST_FORM_REPOSITORY,
      useClass: SupabaseInterestFormRepository,
    },
    { provide: INVITE_REPOSITORY, useClass: SupabaseInviteRepository },
    { provide: MEMBER_REPOSITORY, useClass: SupabaseMemberRepository },
    { provide: PNM_REPOSITORY, useClass: SupabasePnmRepository },
    { provide: ROLE_REPOSITORY, useClass: SupabaseRoleRepository },
    { provide: ROLE_TIER_REPOSITORY, useClass: SupabaseRoleTierRepository },
  ],
})
export class ChapterSetupModule {}
