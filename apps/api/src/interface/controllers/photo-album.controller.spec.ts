import { PhotoAlbumController } from './photo-album.controller';
import { SystemPermissions } from '#domain/constants/permissions';
import { InvalidInputError } from '#domain/errors/domain-error';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import {
  photosCursor,
  type PhotoAlbumService,
} from '../../application/services/photo-album.service';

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

/** `GET /v1/albums/:id`: the page it is asked for. */
describe('PhotoAlbumController paging', () => {
  const get = jest.fn();
  const controller = new PhotoAlbumController({
    get,
  } as unknown as PhotoAlbumService);
  const last = {
    created_at: '2026-11-03T10:00:00.123456+00:00',
    id: '0a000000-0000-4000-8000-000000000001',
  };

  it("reads after the previous page's cursor, and from the start without one", () => {
    void controller.get('ch-1', 'u-1', 'al-1', {
      after: photosCursor(last),
      limit: 90,
    });
    void controller.get('ch-1', 'u-1', 'al-1', {});

    expect(get.mock.calls).toEqual([
      ['al-1', 'ch-1', 'u-1', { after: last, limit: 90 }],
      ['al-1', 'ch-1', 'u-1', { after: null, limit: undefined }],
    ]);
  });

  it('refuses a cursor it never handed out', () => {
    expect(() =>
      controller.get('ch-1', 'u-1', 'al-1', { after: 'page-2' }),
    ).toThrow(InvalidInputError);
  });
});
