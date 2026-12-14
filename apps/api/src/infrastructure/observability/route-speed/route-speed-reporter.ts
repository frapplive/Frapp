import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  CONSOLE_ORIGIN,
  ConsoleSpeedSender,
  IdentityTokens,
  type SendOutcome,
} from './console-speed-sender';
import { routeSpeed } from './route-speed';

/**
 * Where this API's minutes go: `staging` or `production` on Cloud Run, or
 * `null` anywhere else. `RouteSpeedModule` provides it.
 */
export const ROUTE_SPEED_ENV = Symbol('ROUTE_SPEED_ENV');
export type RouteSpeedEnv = 'staging' | 'production' | null;

/** Posts land a few seconds past each minute, once its last requests have finished. */
const SEND_OFFSET_MS = 3_000;
const MINUTE_MS = 60_000;
/** A failing send is logged at most this often. */
const LOG_EVERY_MS = 10 * 60_000;

/**
 * Starts the speed recorder (#7512) on a deployed API and sends its minutes
 * to the console each minute, and once more as the instance stops (Cloud Run
 * gives a stopping instance ten seconds; `enableShutdownHooks` in
 * `configureApp` calls this). Off everywhere else: a laptop, CI and the e2e
 * suite record nothing and send nothing, since only Cloud Run's metadata
 * server can vouch for the API to the console.
 */
@Injectable()
export class RouteSpeedReporter
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger('RouteSpeed');
  private sender: ConsoleSpeedSender | null = null;
  private timer: NodeJS.Timeout | null = null;
  private lastLogged = 0;

  constructor(@Inject(ROUTE_SPEED_ENV) private readonly env: RouteSpeedEnv) {}

  onApplicationBootstrap(): void {
    const env = this.env;
    if (env === null) return;
    this.sender = new ConsoleSpeedSender(routeSpeed.recorder, {
      env,
      revision: process.env.K_REVISION?.trim() || 'unknown',
      tokens: new IdentityTokens(CONSOLE_ORIGIN),
    });
    routeSpeed.start();
    this.schedule();
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.sender) return;
    routeSpeed.stop();
    this.report(await this.sender.flush(true));
  }

  private schedule(): void {
    const now = Date.now();
    const next =
      Math.floor(now / MINUTE_MS) * MINUTE_MS + MINUTE_MS + SEND_OFFSET_MS;
    this.timer = setTimeout(() => {
      void this.tick();
    }, next - now);
    this.timer.unref();
  }

  private async tick(): Promise<void> {
    if (!this.sender) return;
    this.report(await this.sender.flush());
    if (this.sender && routeSpeed.recording) this.schedule();
  }

  private report(outcome: SendOutcome): void {
    if (!('failed' in outcome)) return;
    const now = Date.now();
    if (now - this.lastLogged < LOG_EVERY_MS) return;
    this.lastLogged = now;
    this.logger.warn(
      `Speed minutes not sent to the console (${outcome.failed}); ${outcome.held} waiting, ${outcome.dropped} dropped`,
    );
  }
}
