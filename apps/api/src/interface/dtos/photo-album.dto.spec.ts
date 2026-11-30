import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdatePhotoAlbumDto } from './photo-album.dto';

/** `PATCH /v1/albums/:id` (#6263): what "no change" and a clear mean. */
describe('UpdatePhotoAlbumDto', () => {
  const errorsFor = async (body: object) =>
    (await validate(plainToInstance(UpdatePhotoAlbumDto, body))).map(
      (error) => error.property,
    );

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
});
