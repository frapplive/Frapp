import { Module } from '@nestjs/common';
import { DesktopUpdateService } from '../../application/services/desktop-update/desktop-update.service';
import { DesktopDownloadController } from '../../interface/controllers/desktop-download.controller';
import { DesktopUpdateController } from '../../interface/controllers/desktop-update.controller';
import { GcsSignedUrlClient } from '../../infrastructure/google/gcs-signed-url.client';
import { DESKTOP_RELEASES_BUCKET } from '#domain/constants/desktop-updates';
import { deploymentEnvironment } from '#domain/utils/deployment-environment';
import {
  DESKTOP_RELEASE_STORE,
  DesktopReleaseStoreError,
  type IDesktopReleaseStore,
} from '#domain/adapters/desktop-release-store.interface';

const unavailable = () =>
  Promise.reject(new DesktopReleaseStoreError('not_production'));

/** A laptop, CI and the e2e suite hold no releases, and never ask Google for production's. */
const NO_RELEASES: IDesktopReleaseStore = {
  signedReadUrl: unavailable,
  publishedObjects: unavailable,
  readText: unavailable,
};

/** Production's bucket on production, and nothing anywhere else. */
export function desktopReleaseStore(
  env: { NODE_ENV?: string; SUPABASE_URL?: string } = process.env,
): IDesktopReleaseStore {
  return deploymentEnvironment(env) === 'production'
    ? new GcsSignedUrlClient(DESKTOP_RELEASES_BUCKET)
    : NO_RELEASES;
}

/**
 * `GET /v1/desktop/updates/:file`: the desktop app's update address (#4843),
 * and `GET /v1/desktop/downloads`: where a person gets the app (#6423).
 */
@Module({
  controllers: [DesktopUpdateController, DesktopDownloadController],
  providers: [
    DesktopUpdateService,
    { provide: DESKTOP_RELEASE_STORE, useFactory: () => desktopReleaseStore() },
  ],
})
export class DesktopUpdateModule {}
