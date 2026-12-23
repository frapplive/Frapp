import { createHash } from 'node:crypto';
import {
  FOUNDING_CHAPTER_COUNT,
  WAITLIST_DETAILS_INVALID_CODE,
} from '@repo/validation';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { IWaitlistRepository } from '#domain/repositories/waitlist.repository.interface';
import { WaitlistService } from './waitlist.service';
import { InvalidInputError } from '#domain/errors/domain-error';

/** Lets the confirmation, which runs after the answer, finish. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function setup(created = true, sent = true) {
  const repo: jest.Mocked<IWaitlistRepository> = {
    join: jest.fn().mockResolvedValue({ id: 'row-1', created }),
    markConfirmationSent: jest.fn().mockResolvedValue(undefined),
    saveDetails: jest.fn().mockResolvedValue(true),
  };
  const sendWaitlistJoinedEmail = jest.fn().mockResolvedValue(sent);
  const email = { sendWaitlistJoinedEmail } as unknown as IEmailProvider;
  return {
    repo,
    sendWaitlistJoinedEmail,
    service: new WaitlistService(repo, email),
  };
}

describe('WaitlistService.join', () => {
  it('stores the address trimmed and lower case, with the hash of the token it answers', async () => {
    const { repo, service } = setup();
    const { token } = await service.join({
      email: '  President@Example.COM ',
      siteVersion: ' 2026-12-a ',
    });
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(repo.join).toHaveBeenCalledWith({
      email: 'president@example.com',
      siteVersion: '2026-12-a',
      tokenHash: sha256(token),
    });
  });

  it('mails a new address once, with the founding count, and records it', async () => {
    const { repo, sendWaitlistJoinedEmail, service } = setup(true);
    await service.join({ email: 'a@example.com', siteVersion: 'v1' });
    await settle();
    expect(sendWaitlistJoinedEmail).toHaveBeenCalledTimes(1);
    expect(sendWaitlistJoinedEmail).toHaveBeenCalledWith({
      to: 'a@example.com',
      foundingCount: FOUNDING_CHAPTER_COUNT,
    });
    expect(repo.markConfirmationSent).toHaveBeenCalledWith('row-1');
  });

  it('answers before the mail goes out, so timing says nothing about the address', async () => {
    const { sendWaitlistJoinedEmail, service } = setup(true);
    let release: (sent: boolean) => void = () => undefined;
    sendWaitlistJoinedEmail.mockReturnValue(
      new Promise<boolean>((resolve) => (release = resolve)),
    );
    await expect(
      service.join({ email: 'a@example.com', siteVersion: 'v1' }),
    ).resolves.toEqual({ token: expect.any(String) });
    release(true);
  });

  it('lower-cases only ASCII letters, so an address never grows past its checked length', async () => {
    const { repo, service } = setup();
    await service.join({ email: 'İA@Example.com', siteVersion: 'v1' });
    expect(repo.join.mock.calls[0][0].email).toBe('İa@example.com');
  });

  it('mails nothing for an address already on the list, and answers the same shape', async () => {
    const { repo, sendWaitlistJoinedEmail, service } = setup(false);
    const answer = await service.join({
      email: 'a@example.com',
      siteVersion: 'v1',
    });
    expect(Object.keys(answer)).toEqual(['token']);
    await settle();
    expect(sendWaitlistJoinedEmail).not.toHaveBeenCalled();
    expect(repo.markConfirmationSent).not.toHaveBeenCalled();
  });

  it('keeps the sign-up when the mail does not go out', async () => {
    const { repo, service } = setup(true, false);
    await expect(
      service.join({ email: 'a@example.com', siteVersion: 'v1' }),
    ).resolves.toEqual({ token: expect.any(String) });
    await settle();
    expect(repo.markConfirmationSent).not.toHaveBeenCalled();
  });

  it('still answers when recording the mail fails', async () => {
    const { repo, service } = setup(true, true);
    repo.markConfirmationSent.mockRejectedValue(new Error('db down'));
    await expect(
      service.join({ email: 'a@example.com', siteVersion: 'v1' }),
    ).resolves.toEqual({ token: expect.any(String) });
  });

  it('answers a different token each time', async () => {
    const { service } = setup(false);
    const one = await service.join({
      email: 'a@example.com',
      siteVersion: 'v1',
    });
    const two = await service.join({
      email: 'a@example.com',
      siteVersion: 'v1',
    });
    expect(one.token).not.toBe(two.token);
  });
});

describe('WaitlistService.saveDetails', () => {
  it('saves trimmed details by the token hash, with blanks as null', async () => {
    const { repo, service } = setup();
    await service.saveDetails({
      token: 'tok',
      school: '  University   of Iowa ',
      organization: '   ',
    });
    expect(repo.saveDetails).toHaveBeenCalledWith(sha256('tok'), {
      school: 'University of Iowa',
      organization: null,
    });
  });

  it('leaves a field the request left out as it is', async () => {
    const { repo, service } = setup();
    await service.saveDetails({ token: 'tok', organization: 'Example' });
    expect(repo.saveDetails).toHaveBeenCalledWith(sha256('tok'), {
      school: undefined,
      organization: 'Example',
    });
  });

  it('refuses a token no sign-up holds with waitlist.details.invalid', async () => {
    const { repo, service } = setup();
    repo.saveDetails.mockResolvedValue(false);
    const refusal = await service
      .saveDetails({ token: 'old', school: 'X' })
      .catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(InvalidInputError);
    expect((refusal as InvalidInputError).getResponse()).toMatchObject({
      code: WAITLIST_DETAILS_INVALID_CODE,
    });
  });
});
