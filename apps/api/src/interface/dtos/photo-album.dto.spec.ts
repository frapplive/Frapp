import { ALBUM_PAGE_MAX } from '@repo/validation';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate } from 'class-validator';
import {
  AddAlbumPhotosDto,
  AlbumPageQueryDto,
  UpdatePhotoAlbumDto,
} from './photo-album.dto';

/** The properties of `body` the DTO refuses. */
async function refused(dto: ClassConstructor<object>, body: object) {
  return (await validate(plainToInstance(dto, body))).map(
    (error) => error.property,
  );
}

/** `PATCH /v1/albums/:id` (#6263): what "no change" and a clear mean. */
describe('UpdatePhotoAlbumDto', () => {
  const errorsFor = (body: object) => refused(UpdatePhotoAlbumDto, body);

  it('takes a missing title as no change, and refuses a null or blank one', async () => {
    expect(await errorsFor({})).toEqual([]);
    expect(await errorsFor({ title: null })).toEqual(['title']);
    expect(await errorsFor({ title: '   ' })).toEqual(['title']);
  });

  it('takes a null cover as back to the first photo', async () => {
    expect(await errorsFor({ cover_photo_id: null })).toEqual([]);
    expect(await errorsFor({ cover_photo_id: 'not-a-uuid' })).toEqual([
      'cover_photo_id',
    ]);
  });

  it('takes a place for the cover inside the photo only, with both its halves', async () => {
    const errors = (cover_focus: unknown) => errorsFor({ cover_focus });

    for (const inside of [{ x: 0, y: 100 }, { x: 33.4, y: 50 }, null]) {
      expect(await errors(inside)).toEqual([]);
    }
    for (const outside of [
      { x: -1, y: 50 },
      { x: 50, y: 100.1 },
      { x: 50 },
      { x: '50', y: 50 },
      { x: null, y: null },
      'center',
    ]) {
      expect(await errors(outside)).toEqual(['cover_focus']);
    }
  });
});

/** `GET /v1/albums/:id`: the page asked for, read off the query string. */
describe('AlbumPageQueryDto', () => {
  it('takes a page size up to the most one read returns', async () => {
    expect(await refused(AlbumPageQueryDto, {})).toEqual([]);
    expect(
      plainToInstance(AlbumPageQueryDto, { limit: `${ALBUM_PAGE_MAX}` }).limit,
    ).toBe(ALBUM_PAGE_MAX);
    expect(
      await refused(AlbumPageQueryDto, { limit: `${ALBUM_PAGE_MAX}` }),
    ).toEqual([]);
    for (const limit of ['0', `${ALBUM_PAGE_MAX + 1}`, '1.5', 'all']) {
      expect(await refused(AlbumPageQueryDto, { limit })).toEqual(['limit']);
    }
  });
});

/** `POST /v1/albums/:id/photos`: the channel the maker was told would see it. */
describe('AddAlbumPhotosDto', () => {
  it('takes no channel, or one by its id', async () => {
    const errors = (limited_to_channel_id: unknown) =>
      refused(AddAlbumPhotosDto, { limited_to_channel_id });

    expect(await errors(undefined)).toEqual([]);
    expect(await errors(null)).toEqual([]);
    expect(await errors('0a000000-0000-4000-8000-000000000001')).toEqual([]);
    expect(await errors('officers')).toEqual(['limited_to_channel_id']);
    expect(await errors('')).toEqual(['limited_to_channel_id']);
  });
});
