import { PhotoAlbumController } from './photo-album.controller';
import { SystemPermissions } from '#domain/constants/permissions';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';

/**
 * Who may reach the album routes (#6263, #6438). The class needs
 * `members:view`; turning a channel's album on or off also needs
 * `channels:manage`, the permission that edits a channel's settings. The
 * route-access ledger counts the class-level permission as declared, so only
 * this spec notices the handler's own being dropped.
 */
describe('PhotoAlbumController permissions', () => {
  const proto = PhotoAlbumController.prototype;

  it('holds every route to members:view', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, PhotoAlbumController)).toEqual([
      SystemPermissions.MEMBERS_VIEW,
    ]);
  });

  it("holds turning a channel's album on or off to channels:manage", () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, proto.setChannelAlbum)).toEqual(
      [SystemPermissions.CHANNELS_MANAGE],
    );
  });

  it("lets any member read a channel's album switch", () => {
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, proto.channelAlbum),
    ).toBeUndefined();
  });
});
