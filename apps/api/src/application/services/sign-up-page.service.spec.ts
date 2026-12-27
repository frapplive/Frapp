import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type {
  ISignUpPageRenderer,
  SignUpPage,
} from '#domain/adapters/pdf.interface';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import { ConflictError, NotFoundError } from '#domain/errors/domain-error';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { InterestFormService } from './interest-form.service';
import { SignUpPageService } from './sign-up-page.service';

const CODE = {
  id: 'code-1',
  label: 'quad-table',
  path: '/f/k3mz?src=quad-table',
};

function setUp(chapter: Record<string, unknown> = {}, offered = true) {
  const render = jest.fn<Promise<Uint8Array>, [SignUpPage]>();
  render.mockResolvedValue(new Uint8Array([1]));
  const storage = {
    downloadFile: jest.fn().mockResolvedValue(new Uint8Array([9])),
    uploadFile: jest.fn().mockResolvedValue(undefined),
    getSignedDownloadUrl: jest.fn().mockResolvedValue('https://files/page'),
  };
  const service = new SignUpPageService(
    {
      getSettings: jest
        .fn()
        .mockResolvedValue(
          offered
            ? { offered, form: { path: '/f/k3mz' }, labels: [CODE] }
            : { offered, form: null, labels: [] },
        ),
    } as unknown as InterestFormService,
    {
      findById: jest.fn().mockResolvedValue({
        id: 'chapter-1',
        name: 'Beta Theta Omega',
        university: 'Westfield University',
        org_archetype: 'ifc',
        logo_path: null,
        branding: { greek_letters: 'ΒΘΩ' },
        ...chapter,
      }),
    } as unknown as IChapterRepository,
    storage as unknown as IStorageProvider,
    { render },
    {
      get: () => 'https://app.example.com/',
    } as unknown as ConfigService,
  );
  return { service, render, storage };
}

describe('SignUpPageService', () => {
  it("makes a code's page, and links to it for an hour as a page to look at", async () => {
    const { service, render, storage } = setUp();
    const made = await service.make('chapter-1', 'user-1', CODE.id);

    expect(render.mock.calls[0][0]).toMatchObject({
      chapterName: 'Beta Theta Omega',
      school: 'Westfield University',
      line: 'Scan to sign up for rush',
      url: 'https://app.example.com/f/k3mz?src=quad-table',
      link: 'app.example.com/f/k3mz',
      place: 'Quad table',
      mark: { letters: 'ΒΘΩ', logo: null },
    });
    expect(made.url).toBe('https://files/page');
    const [bucket, path] = storage.uploadFile.mock.calls[0] as string[];
    expect(bucket).toBe('reports');
    expect(path).toMatch(
      /^chapters\/chapter-1\/reports\/sign-up-page-.+\.pdf$/,
    );
    // No file name asked for: a browser shows it, where it is printed from.
    expect(storage.getSignedDownloadUrl).toHaveBeenCalledWith(
      bucket,
      path,
      3600,
      undefined,
    );
  });

  it("makes the form's own link's page, with no place on it", async () => {
    const { service, render } = setUp();
    await service.make('chapter-1', 'user-1', null);
    expect(render.mock.calls[0][0]).toMatchObject({
      url: 'https://app.example.com/f/k3mz',
      place: null,
    });
  });

  it("wears the chapter's color, or Frapp's gold until it has one", async () => {
    const stored = Object.fromEntries(
      [
        'primary',
        'hover',
        'ring',
        'subtle-bg',
        'border',
        'text',
        'on-primary',
      ].map((role) => [`--accent-${role}`, '#123456']),
    );
    const blue = setUp({ theme_palette: stored });
    await blue.service.make('chapter-1', 'user-1', null);
    expect(blue.render.mock.calls[0][0].accent.primary).toBe('#123456');

    const none = setUp({ theme_palette: {} });
    await none.service.make('chapter-1', 'user-1', null);
    expect(none.render.mock.calls[0][0].accent.primary.toLowerCase()).toBe(
      '#ddb844',
    );
  });

  it("carries the chapter's photo, and makes the page without one it can't load", async () => {
    const { service, render, storage } = setUp({ logo_path: 'c/logo.png' });
    await service.make('chapter-1', 'user-1', null);
    expect(render.mock.calls[0][0].mark.logo).toEqual({
      bytes: new Uint8Array([9]),
    });

    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    storage.downloadFile.mockRejectedValueOnce(new Error('storage is down'));
    await service.make('chapter-1', 'user-1', null);
    expect(render.mock.calls[1][0].mark.logo).toBeNull();
    warn.mockRestore();
  });

  it("uses the chapter's own word for recruitment, and its initials without letters", async () => {
    const { service, render } = setUp({
      vocabulary: { recruitment: 'Recruitment' },
      branding: {},
    });
    await service.make('chapter-1', 'user-1', null);
    expect(render.mock.calls[0][0].line).toBe(
      'Scan to sign up for recruitment',
    );
    expect(render.mock.calls[0][0].mark.letters).toBe('BT');
  });

  it('refuses a code that was removed, and a chapter with no form', async () => {
    await expect(
      setUp().service.make('chapter-1', 'user-1', 'gone'),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      setUp({}, false).service.make('chapter-1', 'user-1', null),
    ).rejects.toBeInstanceOf(ConflictError);
  });
});
