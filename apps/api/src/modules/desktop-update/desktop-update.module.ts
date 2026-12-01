import { Module } from '@nestjs/common';
import { DesktopUpdateService } from '../../application/services/desktop-update/desktop-update.service';
import { DesktopDownloadController } from '../../interface/controllers/desktop-download.controller';
import { DesktopUpdateController } from '../../interface/controllers/desktop-update.controller';
import { GcsSignedUrlClient } from '../../infrastructure/google/gcs-signed-url.client';
import { desktopReleasesBucket } from '#domain/constants/desktop-updates';
import { deploymentEnvironment } from '../../interface/http/deployment-environment';
import { DESKTOP_RELEASE_STORE } from '#domain/adapters/desktop-release-store.interface';

/** The store for the bucket this deployment serves, and no other. */
export function desktopReleaseStore(
  env: { NODE_ENV?: string; SUPABASE_URL?: string } = process.env,
): GcsSignedUrlClient {
  return new GcsSignedUrlClient(
    desktopReleasesBucket(deploymentEnvironment(env)),
  );
}

/**
 * `GET /v1/desktop/updates/:file`: the desktop app's update address (#4843),
 * and `GET /v1/desktop/downloads`: where a person gets the app (#6423).
 * Each deployment serves its own environment's bucket: production Frapp's,
 * staging Frapp Staging's.
 */
@Module({
  controllers: [DesktopUpdateController, DesktopDownloadController],
  providers: [
    DesktopUpdateService,
    { provide: DESKTOP_RELEASE_STORE, useFactory: () => desktopReleaseStore() },
  ],
})
export class DesktopUpdateModule {}
