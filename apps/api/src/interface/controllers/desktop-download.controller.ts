import {
  Controller,
  Get,
  Header,
  Logger,
  NotFoundException,
  Param,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiFoundResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { DesktopUpdateService } from '../../application/services/desktop-update/desktop-update.service';
import { toReportableError } from '../../infrastructure/observability/reportable-error';
import { DesktopReleaseStoreError } from '#domain/adapters/desktop-release-store.interface';
import {
  DESKTOP_PLATFORMS,
  isDesktopPlatform,
} from '#domain/constants/desktop-updates';
import { DesktopDownloadsDto } from '../dtos/desktop-download.dto';

/**
 * Where a person gets the desktop app (#6423): what the web app's "Get the
 * desktop app" bar reads, and a link that always leads to the newest
 * installer, so one address can be shared and never goes stale. The files
 * themselves are served by `GET /v1/desktop/updates/:file`
 * (`DesktopUpdateController`), from the same private bucket.
 *
 * No auth guard, for that route's reason: the installer is what anyone may
 * download, and the link is opened from a browser with no session. The
 * per-address read limit applies.
 */
@ApiTags('Desktop updates')
@Controller('desktop/downloads')
export class DesktopDownloadController {
  private readonly logger = new Logger(DesktopDownloadController.name);

  constructor(private readonly updates: DesktopUpdateService) {}

  @Get()
  // A release changes the answer, and nothing between the web app and this
  // API may keep the old one.
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'The newest desktop installer for each kind of computer',
  })
  @ApiOkResponse({ type: DesktopDownloadsDto })
  async list(): Promise<DesktopDownloadsDto> {
    try {
      return await this.updates.downloads();
    } catch (error) {
      if (!(error instanceof DesktopReleaseStoreError)) throw error;
      // The bar is a suggestion: where the bucket can't be reached (a laptop,
      // CI) it offers nothing. The reason is logged, since on staging or
      // production it is a fault.
      this.logger.warn(`Desktop downloads unavailable: ${error.reason}`);
      return { windows: null, mac: null, linux: null };
    }
  }

  @Get(':platform')
  @ApiOperation({
    summary:
      'The newest desktop installer for a platform: redirects to a time-limited download link',
  })
  @ApiParam({ name: 'platform', enum: DESKTOP_PLATFORMS })
  @ApiFoundResponse({ description: 'The download link, in `Location`' })
  @ApiNotFoundResponse({
    description: 'No version has been released to everyone on this platform',
  })
  @ApiServiceUnavailableResponse({
    description: 'This API cannot reach the releases bucket',
  })
  async download(
    @Param('platform') platform: string,
    @Res() response: Response,
  ): Promise<void> {
    if (!isDesktopPlatform(platform)) throw new NotFoundException();
    let link: string | null;
    try {
      const installer = (await this.updates.downloads())[platform];
      link = installer ? await this.updates.linkFor(installer.file) : null;
    } catch (error) {
      if (!(error instanceof DesktopReleaseStoreError)) throw error;
      this.logger.warn(`Desktop download link unavailable: ${error.reason}`);
      throw new ServiceUnavailableException(
        'Desktop downloads are unavailable',
        { cause: toReportableError(error) },
      );
    }
    if (!link) throw new NotFoundException();
    response.setHeader('Cache-Control', 'no-store');
    response.redirect(302, link);
  }
}
