import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Response } from 'express';
import { DesktopReleaseStoreError } from '#domain/adapters/desktop-release-store.interface';
import type { DesktopUpdateService } from '../../application/services/desktop-update/desktop-update.service';
import { DesktopDownloadController } from './desktop-download.controller';

const OUT = {
  windows: { version: '0.2.0', file: 'Frapp-Setup-0.2.0.exe' },
  mac: null,
  linux: null,
};

function setup(downloads: jest.Mock, linkFor = jest.fn()) {
  const controller = new DesktopDownloadController({
    downloads,
    linkFor,
  } as unknown as DesktopUpdateService);
  const response = { setHeader: jest.fn(), redirect: jest.fn() };
  return {
    controller,
    response,
    linkFor,
    send: response as unknown as Response,
  };
}

describe('DesktopDownloadController', () => {
  it('lists the newest installer per platform', async () => {
    const { controller } = setup(jest.fn().mockResolvedValue(OUT));
    await expect(controller.list()).resolves.toEqual(OUT);
  });

  it('offers nothing, rather than failing the page, where the bucket cannot be reached', async () => {
    const { controller } = setup(
      jest.fn().mockRejectedValue(new DesktopReleaseStoreError('list_403')),
    );
    await expect(controller.list()).resolves.toEqual({
      windows: null,
      mac: null,
      linux: null,
    });
  });

  it('redirects to the newest installer, uncached', async () => {
    const { controller, response, linkFor, send } = setup(
      jest.fn().mockResolvedValue(OUT),
      jest.fn().mockResolvedValue('https://storage.example/exe?sig=1'),
    );

    await controller.download('windows', send);

    expect(linkFor).toHaveBeenCalledWith('Frapp-Setup-0.2.0.exe');
    expect(response.setHeader).toHaveBeenCalledWith(
      'Cache-Control',
      'no-store',
    );
    expect(response.redirect).toHaveBeenCalledWith(
      302,
      'https://storage.example/exe?sig=1',
    );
  });

  it('answers 404 for a platform with no version out, and for one that is not a platform', async () => {
    const downloads = jest.fn().mockResolvedValue(OUT);
    const { controller, response, send } = setup(downloads);

    await expect(controller.download('mac', send)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(controller.download('android', send)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(downloads).toHaveBeenCalledTimes(1);
    expect(response.redirect).not.toHaveBeenCalled();
  });

  it('answers 503, without the reason, when the bucket cannot be reached', async () => {
    const { controller, send } = setup(
      jest.fn().mockRejectedValue(new DesktopReleaseStoreError('sign_403')),
    );
    const failure = await controller
      .download('windows', send)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ServiceUnavailableException);
    expect((failure as Error).message).not.toContain('sign_403');
  });

  it('lets any other error through', async () => {
    const { controller } = setup(
      jest.fn().mockRejectedValue(new TypeError('bug')),
    );
    await expect(controller.list()).rejects.toBeInstanceOf(TypeError);
  });
});
