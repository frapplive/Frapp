import { ApiProperty } from '@nestjs/swagger';

/** The installer everyone gets on one kind of computer. */
export class DesktopDownloadDto {
  @ApiProperty({ description: 'The version, like `0.2.0`', example: '0.2.0' })
  version: string;

  @ApiProperty({
    description:
      "The installer's file name. `GET /v1/desktop/downloads/{platform}` redirects to it.",
    example: 'Frapp-Setup-0.2.0.exe',
  })
  file: string;
}

/**
 * The desktop app this deployment offers for download: Frapp on production,
 * Frapp Staging on staging. A platform is null until a version has been
 * released to everyone on it (a version still on the beta channel is not
 * offered), and all are null where this API cannot reach its releases
 * bucket.
 */
export class DesktopDownloadsDto {
  @ApiProperty({ type: DesktopDownloadDto, nullable: true })
  windows: DesktopDownloadDto | null;

  @ApiProperty({ type: DesktopDownloadDto, nullable: true })
  mac: DesktopDownloadDto | null;

  @ApiProperty({ type: DesktopDownloadDto, nullable: true })
  linux: DesktopDownloadDto | null;
}
