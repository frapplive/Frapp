import { Module } from '@nestjs/common';
import { SupabaseChatMuteRepository } from '../../infrastructure/supabase/repositories/supabase-chat-mute.repository';
import { CHAT_MUTE_REPOSITORY } from '#domain/repositories/chat-mute.repository.interface';
import { MemberService } from '../../application/services/member.service';
import { MemberPhoneReachService } from '../../application/services/member-phone-reach.service';
import { PUSH_TOKEN_REPOSITORY } from '#domain/repositories/notification.repository.interface';
import { SupabasePushTokenRepository } from '../../infrastructure/supabase/repositories/supabase-push-token.repository';
import { MemberController } from '../../interface/controllers/member.controller';
import { AlumniController } from '../../interface/controllers/alumni.controller';
import { ChapterModule } from '../chapter/chapter.module';
import { AuthModule } from '../auth/auth.module';
import { ChapterConfigModule } from '../chapter-config/chapter-config.module';
import { RbacModule } from '../rbac/rbac.module';
// ChannelAccessModule → which muted channels a profile's viewer reads (#6334).
import { ChannelAccessModule } from '../channel-access/channel-access.module';
import { ChannelCacheModule } from '../channel-cache/channel-cache.module';
import { STORAGE_PROVIDER } from '#domain/adapters/storage.interface';
import { SupabaseStorageService } from '../../infrastructure/storage/supabase-storage.service';
import { CHAT_CHANNEL_REPOSITORY } from '#domain/repositories/chat.repository.interface';
import { SupabaseChatChannelRepository } from '../../infrastructure/supabase/repositories/supabase-chat-channel.repository';
import { ProfilePhotoModule } from '../profile-photo/profile-photo.module';
// InviteModule → InviteService: the "<name> joined" notices go out when a
// member first finishes onboarding (#5627).
import { InviteModule } from '../invite/invite.module';
import { ChatModule } from '../chat/chat.module';
// RoleEmailModule → RoleEmailService: someone given a role that keeps an email
// is told to change its password (#6598).
import { RoleEmailModule } from '../role-email/role-email.module';

@Module({
  imports: [
    ChapterModule,
    AuthModule,
    ChapterConfigModule,
    RbacModule,
    ChannelAccessModule,
    // `MemberService.remove` evicts the channels it prunes (#1302).
    ChannelCacheModule,
    ProfilePhotoModule,
    InviteModule,
    // `ChatAttachmentService`: removal discards the uploads of the scheduled
    // messages its cascade takes (#5017).
    ChatModule,
    RoleEmailModule,
  ],
  controllers: [MemberController, AlumniController],
  providers: [
    MemberService,
    // The Directory's "Phone app" filter reads each member's push tokens.
    MemberPhoneReachService,
    { provide: PUSH_TOKEN_REPOSITORY, useClass: SupabasePushTokenRepository },
    { provide: STORAGE_PROVIDER, useClass: SupabaseStorageService },
    // `MemberService.remove` takes a departing member off the chapter's
    // PRIVATE channels (#1302).
    {
      provide: CHAT_CHANNEL_REPOSITORY,
      useClass: SupabaseChatChannelRepository,
    },
    // The profile's `chat_mutes` (#6334).
    {
      provide: CHAT_MUTE_REPOSITORY,
      useClass: SupabaseChatMuteRepository,
    },
  ],
  exports: [MemberService],
})
export class MemberModule {}
