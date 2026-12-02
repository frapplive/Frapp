import { Controller, Get, Header, Headers } from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  PRODUCTION_NATIVE_APP,
  STAGING_NATIVE_APP,
  type NativeApp,
} from '@repo/validation';
import { CLIENT_VERSION_HEADER } from '#domain/constants/client-version';
import { ClientPolicyService } from '../../application/services/client-policy.service';
import { StagingAppFloorService } from '../../application/services/staging-app-floor.service';
import { ClientPolicyDto } from '../dtos/client-policy.dto';
import {
  type DeploymentEnvironment,
  deploymentEnvironment,
} from '../http/deployment-environment';

/**
 * The app this deployment serves: Frapp Staging is built to talk only to
 * staging (`apps/mobile/app.config.js`), and production, a laptop and CI serve
 * the store app. It picks the default update link.
 */
export function servedNativeApp(
  environment: DeploymentEnvironment = deploymentEnvironment(),
): NativeApp {
  return environment === 'staging' ? STAGING_NATIVE_APP : PRODUCTION_NATIVE_APP;
}

/**
 * The minimum-version check the mobile app runs at launch (#2526).
 *
 * No auth guard, deliberately: the app asks before anyone signs in, and a
 * build too old to sign in is exactly the one that must be told. The answer
 * reveals nothing but a store link and whether the caller's own build is
 * still served. The global throttler's read bucket still applies.
 */
@ApiTags('Client policy')
@Controller('client-policy')
export class ClientPolicyController {
  constructor(
    private readonly clientPolicy: ClientPolicyService,
    private readonly stagingFloor: StagingAppFloorService,
  ) {}

  @Get()
  // The answer depends on a request header, so no shared cache may store it
  // (Render fronts the API with a CDN). Without this, one build's answer could
  // be served to another.
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Whether the calling mobile build is still supported',
  })
  // Named exactly as `@Headers()` below reads it: Swagger documents that
  // decorator as a required header of its own, and only a matching name
  // merges the two into one optional parameter.
  @ApiHeader({
    name: CLIENT_VERSION_HEADER,
    required: false,
    description:
      'The calling build, as `<ios|android>/<version>+<build>` (for example `ios/0.9.0+12`). Mobile sends it on every request.',
  })
  @ApiOkResponse({ type: ClientPolicyDto })
  async get(
    @Headers(CLIENT_VERSION_HEADER) clientVersion?: string,
  ): Promise<ClientPolicyDto> {
    const app = servedNativeApp();
    // Only Frapp Staging has an automatic floor (#6487); the store app keeps
    // its hand-set minimum alone and reads no table.
    const floor =
      app === STAGING_NATIVE_APP
        ? await this.stagingFloor.forHeader(clientVersion)
        : null;
    const policy = this.clientPolicy.resolve(clientVersion, app, floor);
    return {
      update_required: policy.updateRequired,
      update_url: policy.updateUrl,
    };
  }
}
