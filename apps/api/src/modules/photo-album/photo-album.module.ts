import { Module } from '@nestjs/common';
import { PhotoAlbumService } from '../../application/services/photo-album.service';
import { PhotoAlbumController } from '../../interface/controllers/photo-album.controller';
import { PHOTO_ALBUM_REPOSITORY } from '#domain/repositories/photo-album.repository.interface';
import { SupabasePhotoAlbumRepository } from '../../infrastructure/supabase/repositories/supabase-photo-album.repository';
import { STORAGE_PROVIDER } from '#domain/adapters/storage.interface';
import { SupabaseStorageService } from '../../infrastructure/storage/supabase-storage.service';
// RbacModule → PermissionsGuard's role lookups and `albums:manage`.
import { RbacModule } from '../rbac/rbac.module';
// ChatBlockModule → ChatBlockService: an album hides photos by someone the
// reader blocked, as chat does.
import { ChatBlockModule } from '../chat-block/chat-block.module';
// ChannelAccessModule → ChannelAccessService: an album a channel keeps shows
// only to the channel's readers (#6438, #6439 A), by chat's own predicate.
import { ChannelAccessModule } from '../channel-access/channel-access.module';

/** Photos (#6263): `/v1/albums` and one album's routes. */
@Module({
  imports: [RbacModule, ChatBlockModule, ChannelAccessModule],
  controllers: [PhotoAlbumController],
  providers: [
    PhotoAlbumService,
    { provide: PHOTO_ALBUM_REPOSITORY, useClass: SupabasePhotoAlbumRepository },
    { provide: STORAGE_PROVIDER, useClass: SupabaseStorageService },
  ],
})
export class PhotoAlbumModule {}
