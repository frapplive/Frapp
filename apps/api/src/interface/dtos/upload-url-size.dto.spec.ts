import {
  ArgumentMetadata,
  BadRequestException,
  ValidationPipe,
} from '@nestjs/common';
import { VALIDATION_PIPE_OPTIONS } from '../pipes/validation-pipe.options';
import { RequestBackworkUploadUrlDto } from './backwork.dto';
import { RequestDocumentUploadUrlDto } from './chapter-document.dto';
import { RequestChatUploadUrlDto } from './chat.dto';
import { RequestProofUploadUrlDto } from './service-entry.dto';
import { RequestAvatarUploadUrlDto } from './user.dto';
import { RequestTaskPhotoUploadUrlDto } from './task.dto';

/**
 * `size_bytes` on the six upload-URL requests (#2913). `@IsOptional` skips
 * `null` as well as `undefined`, so `{"size_bytes": null}` used to pass the
 * pipe and reach the service's ceiling check, which answered "File exceeds the
 * 25 MB upload limit" for a file of no stated size. Omitting the field is how a
 * client says it doesn't know; `null` is now refused as not an integer.
 *
 * Run through the real pipe options, as `bootstrap.ts` registers them.
 */
describe.each([
  ['RequestBackworkUploadUrlDto', RequestBackworkUploadUrlDto],
  ['RequestDocumentUploadUrlDto', RequestDocumentUploadUrlDto],
  ['RequestChatUploadUrlDto', RequestChatUploadUrlDto],
  ['RequestProofUploadUrlDto', RequestProofUploadUrlDto],
  ['RequestAvatarUploadUrlDto', RequestAvatarUploadUrlDto],
  ['RequestTaskPhotoUploadUrlDto', RequestTaskPhotoUploadUrlDto],
])('%s size_bytes (#2913)', (_name, metatype) => {
  const pipe = new ValidationPipe(VALIDATION_PIPE_OPTIONS);
  const metadata: ArgumentMetadata = { type: 'body', metatype };
  const transform = (payload: unknown) => pipe.transform(payload, metadata);
  const base = { filename: 'notes.pdf', content_type: 'application/pdf' };

  it('accepts a request that omits it', async () => {
    await expect(transform(base)).resolves.toEqual(
      expect.not.objectContaining({ size_bytes: expect.anything() }),
    );
  });

  it('accepts a size', async () => {
    await expect(transform({ ...base, size_bytes: 2048 })).resolves.toEqual(
      expect.objectContaining({ size_bytes: 2048 }),
    );
  });

  it('refuses null as not an integer, rather than as too large', async () => {
    const error = await transform({ ...base, size_bytes: null }).then(
      () => null,
      (thrown: unknown) => thrown,
    );

    expect(error).toBeInstanceOf(BadRequestException);
    expect(
      JSON.stringify((error as BadRequestException).getResponse()),
    ).toMatch(/size_bytes must be an integer/);
  });

  it('refuses a negative size_bytes', async () => {
    const error = await transform({ ...base, size_bytes: -1 }).then(
      () => null,
      (thrown: unknown) => thrown,
    );

    expect(error).toBeInstanceOf(BadRequestException);
    expect(
      JSON.stringify((error as BadRequestException).getResponse()),
    ).toMatch(/size_bytes must not be less than 0/);
  });

  it('accepts a 255-character filename and refuses a 256-character one', async () => {
    const maxFilename = 'a'.repeat(255);
    await expect(
      transform({ ...base, filename: maxFilename }),
    ).resolves.toEqual(expect.objectContaining({ filename: maxFilename }));

    await expect(
      transform({ ...base, filename: 'a'.repeat(256) }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts a 255-character content_type and refuses a 256-character one', async () => {
    const maxContentType = 'a'.repeat(255);
    await expect(
      transform({ ...base, content_type: maxContentType }),
    ).resolves.toEqual(
      expect.objectContaining({ content_type: maxContentType }),
    );

    await expect(
      transform({ ...base, content_type: 'a'.repeat(256) }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses a missing filename or content_type', async () => {
    await expect(
      transform({ content_type: base.content_type }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(transform({ filename: base.filename })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('RequestChatUploadUrlDto extra fields', () => {
  const pipe = new ValidationPipe(VALIDATION_PIPE_OPTIONS);
  const metadata: ArgumentMetadata = {
    type: 'body',
    metatype: RequestChatUploadUrlDto,
  };
  const transform = (payload: unknown) => pipe.transform(payload, metadata);
  const base = { filename: 'clip.mp4', content_type: 'video/mp4' };

  it('accepts with_preview, duration_seconds, and for_thread', async () => {
    await expect(
      transform({
        ...base,
        with_preview: true,
        duration_seconds: 30,
        for_thread: true,
      }),
    ).resolves.toEqual(
      expect.objectContaining({
        with_preview: true,
        duration_seconds: 30,
        for_thread: true,
      }),
    );
  });

  it('refuses a non-boolean with_preview', async () => {
    await expect(
      transform({ ...base, with_preview: 'true' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
