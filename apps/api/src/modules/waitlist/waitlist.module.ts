import { Module } from '@nestjs/common';
import { WaitlistService } from '../../application/services/waitlist.service';
import { WaitlistController } from '../../interface/controllers/waitlist.controller';
import { SupabaseWaitlistRepository } from '../../infrastructure/supabase/repositories/supabase-waitlist.repository';
import { WAITLIST_REPOSITORY } from '#domain/repositories/waitlist.repository.interface';
import { EmailModule } from '../email/email.module';

/**
 * The marketing site's chapter waitlist (#7520): `POST /v1/waitlist` and
 * `/v1/waitlist/details`. EmailModule → the confirmation mail.
 */
@Module({
  imports: [EmailModule],
  controllers: [WaitlistController],
  providers: [
    WaitlistService,
    { provide: WAITLIST_REPOSITORY, useClass: SupabaseWaitlistRepository },
  ],
})
export class WaitlistModule {}
