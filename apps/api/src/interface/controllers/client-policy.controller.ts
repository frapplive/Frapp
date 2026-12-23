import { Controller, Get, Header, Headers } from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CLIENT_APP_HEADER,
  PRODUCTION_NATIVE_APP,
  STAGING_NATIVE_APP,
  type NativeApp,
} from '@repo/validation';
import { CLIENT_VERSION_HEADER } from '#domain/constants/client-version';
import { ClientPolicyService } from '../../application/services/client-policy.service';
import { ClientPolicyDto } from '../dtos/client-policy.dto';
import {
  type DeploymentEnvironment,
  deploymentEnvironment,
  movedToProduction,
} from '#domain/utils/deployment-environment';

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
 * Whether the caller is Frapp Staging, asking the staging API: the app a moved
 * staging sends to the store app. A store-identity test build talking to
 * staging (the `e2e` and `preview` profiles) names itself and is not. A binary
 * that names no app predates the header and is taken for Frapp Staging.
 */
export function isFrappStaging(
  app: NativeApp,
  clientApp: string | string[] | undefined,
): boolean {
  if (app !== STAGING_NATIVE_APP) return false;
  if (clientApp === undefined) return true;
  return (
    typeof clientApp === 'string' && clientApp.trim() === STAGING_NATIVE_APP.id
  );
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
  constructor(private readonly clientPolicy: ClientPolicyService) {}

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
  @ApiHeader({
    name: CLIENT_APP_HEADER,
    required: false,
    description:
      'The calling app, by application id (`live.frapp.mobile` or `live.frapp.mobile.staging`). Mobile sends it on every request.',
  })
  @ApiOkResponse({ type: ClientPolicyDto })
  get(
    @Headers(CLIENT_VERSION_HEADER) clientVersion?: string,
    @Headers(CLIENT_APP_HEADER) clientApp?: string,
  ): ClientPolicyDto {
    const app = servedNativeApp();
    const moved = movedToProduction();
    // Once moved, Frapp Staging is sent to the store app at any version. A
    // store-identity test build talking to staging (the emulator proof's)
    // keeps working.
    const movedTo =
      moved && isFrappStaging(app, clientApp) ? PRODUCTION_NATIVE_APP : null;
    const policy = this.clientPolicy.resolve(clientVersion, app, movedTo);
    return {
      update_required: policy.updateRequired,
      update_url: policy.updateUrl,
      moved,
    };
  }
}
