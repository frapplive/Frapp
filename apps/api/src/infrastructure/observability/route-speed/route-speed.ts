import { EventLoopWait } from './event-loop-wait';
import { RouteSpeedRecorder, type RequestSample } from './route-speed-recorder';

/**
 * The process's one recorder (#7512). It records only once `start` has run,
 * which `RouteSpeedModule` does on a deployed API whose minutes have
 * somewhere to go; a laptop, a test or the e2e suite holds nothing.
 */
class RouteSpeed {
  readonly recorder = new RouteSpeedRecorder();
  readonly wait = new EventLoopWait();
  private on = false;

  get recording(): boolean {
    return this.on;
  }

  start(): void {
    this.on = true;
    this.wait.start();
  }

  stop(): void {
    this.on = false;
    this.wait.stop();
  }

  record(sample: RequestSample): void {
    if (this.on) this.recorder.record(sample);
  }
}

export const routeSpeed = new RouteSpeed();
