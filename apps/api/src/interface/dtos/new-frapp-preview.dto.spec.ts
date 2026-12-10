import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { SetNewFrappPreviewDto } from './new-frapp-preview.dto';

/** The failing property names for a body sent to PUT /v1/users/me/new-frapp. */
async function failingProps(payload: Record<string, unknown>) {
  const errors = await validate(
    plainToInstance(SetNewFrappPreviewDto, payload),
  );
  return errors.map((e) => e.property);
}

describe('SetNewFrappPreviewDto (#6443, #6484)', () => {
  it('takes the switch alone, the notice mark alone, or both', async () => {
    await expect(failingProps({ on: true })).resolves.toEqual([]);
    await expect(failingProps({ on: false })).resolves.toEqual([]);
    await expect(failingProps({ notice_seen: true })).resolves.toEqual([]);
    await expect(
      failingProps({ on: true, notice_seen: true }),
    ).resolves.toEqual([]);
  });

  it('refuses an empty body', async () => {
    await expect(failingProps({})).resolves.toEqual(['on']);
  });

  it('refuses notice_seen other than a JSON true', async () => {
    await expect(failingProps({ notice_seen: false })).resolves.toContain(
      'notice_seen',
    );
    await expect(failingProps({ notice_seen: 'true' })).resolves.toContain(
      'notice_seen',
    );
  });

  it('refuses a string for on', async () => {
    await expect(failingProps({ on: 'false' })).resolves.toContain('on');
  });

  it('checks on whenever it is sent, even beside notice_seen', async () => {
    for (const on of ['false', 'true', 'yes', null]) {
      await expect(failingProps({ on, notice_seen: true })).resolves.toContain(
        'on',
      );
    }
  });

  it('refuses a null notice_seen rather than reading it as absent', async () => {
    await expect(failingProps({ notice_seen: null })).resolves.toContain(
      'notice_seen',
    );
    await expect(
      failingProps({ on: true, notice_seen: null }),
    ).resolves.toContain('notice_seen');
  });
});
