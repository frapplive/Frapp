import { Module } from '@nestjs/common';
import { runsOnCloudRun } from '../../config/runtime-platform';
import {
  ROUTE_SPEED_ENV,
  RouteSpeedReporter,
  type RouteSpeedEnv,
} from '../../infrastructure/observability/route-speed/route-speed-reporter';
import { deploymentEnvironment } from '../../interface/http/deployment-environment';

/** A deployed API on Cloud Run reports; a laptop, CI and the e2e suite don't. */
export function routeSpeedEnv(
  env: NodeJS.ProcessEnv = process.env,
): RouteSpeedEnv {
  const deployment = deploymentEnvironment(env);
  return deployment !== 'local' && runsOnCloudRun(env) ? deployment : null;
}

/**
 * The API's speed recorder (#7512): what each route's requests spent their
 * time on, sent to the console once a minute. The recording itself happens in
 * `requestTripsMiddleware`; this module starts it and sends what it holds.
 */
@Module({
  providers: [
    { provide: ROUTE_SPEED_ENV, useFactory: () => routeSpeedEnv() },
    RouteSpeedReporter,
  ],
})
export class RouteSpeedModule {}
