import { Module } from '@nestjs/common';
import { DesktopUpdateService } from '../../application/services/desktop-update/desktop-update.service';
import { DesktopUpdateController } from '../../interface/controllers/desktop-update.controller';
import { GcsSignedUrlClient } from '../../infrastructure/google/gcs-signed-url.client';
import { desktopReleasesBucket } from '#domain/constants/desktop-updates';
import { deploymentEnvironment } from '../../interface/http/deployment-environment';
import { DESKTOP_RELEASE_STORE } from '#domain/adapters/desktop-release-store.interface';

/**
 * `GET /v1/desktop/updates/:file`: the desktop app's update address (#4843).
 * Each deployment serves its own environment's bucket: production Frapp's,
 * staging Frapp Staging's.
 */
@Module({
  controllers: [DesktopUpdateController],
  providers: [
    DesktopUpdateService,
    {
      provide: DESKTOP_RELEASE_STORE,
      useFactory: () =>
        new GcsSignedUrlClient(desktopReleasesBucket(deploymentEnvironment())),
    },
  ],
})
export class DesktopUpdateModule {}
