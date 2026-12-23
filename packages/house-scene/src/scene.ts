import { aim } from "./camera";
import { Director } from "./director";
import { toneOf } from "./draw/colours";
import { clamp, closing } from "./draw/maths";
import { Stage } from "./draw/stage";
import { Pace } from "./pace";
import { picture } from "./picture";
import { Photos } from "./room/photos";
import type { Parts } from "./scene-parts";
import { SceneState } from "./state";
import type {
  HouseCommand,
  HouseEvent,
  HouseFrame,
  HousePlace,
  HouseView,
} from "./view";

/** The narrowest free space that is laid out as a computer's. */
const WIDE = 600;
/** What the walk leaves clear at the bottom, while no words are up. */
const WALKING = 150;
/** Standing still, the fire and the leaves need no more than 30 pictures a second. */
const AT_REST = 1000 / 34;
/** How long after a command something may still be dropping into place. */
const LIVELY = 1600;

/** How long the drawing waits for its letters before it goes ahead without them. */
const LETTERING = 1500;

/** The lettering on the wall is Frapp's own, which a canvas can only use once it has been loaded. */
const lettering = (family: string): Promise<unknown> =>
  Promise.race([
    Promise.all(
      [500, 700, 900].map((weight) =>
        document.fonts.load(`${weight} 20px ${family}`),
      ),
    ).catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, LETTERING)),
  ]);

/** Runs the drawing on a canvas: takes commands, tells what happened. */
export class HouseScene {
  private readonly parts: Parts;
  private readonly director: Director;
  private readonly pace = new Pace();
  private readonly watcher: ResizeObserver;
  private target: HouseFrame | null = null;
  private place: HousePlace | null = null;
  private glanceAt = 0;
  private request = 0;
  private last = 0;
  private livelyUntil = 0;
  private accent = "";
  /** Something changed since the last picture, which is all that draws one when motion is reduced. */
  private stale = true;
  private lettered = false;
  private paused = false;
  private drawn = false;
  private over = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly tell: (event: HouseEvent) => void,
    { family, reduced = false }: { family: string; reduced?: boolean },
  ) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("This browser has no canvas to draw on.");
    const stage = new Stage(ctx, family);
    stage.reduced = reduced;
    const state = new SceneState();
    this.parts = { stage, state, photos: new Photos(() => this.wake()) };
    this.director = new Director(stage, state, (view) => this.settle(view));
    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(canvas);
    void lettering(family).then(() => {
      this.lettered = true;
      this.wake();
    });
  }

  send(command: HouseCommand): void {
    switch (command.type) {
      case "view":
        this.director.show(command.view);
        break;
      case "frame":
        this.target = command.frame;
        this.measure();
        break;
      case "finish":
        this.director.finish();
        break;
      case "motion":
        this.parts.stage.reduced = command.reduced;
        if (command.reduced) this.director.finish();
        break;
      case "pause":
        this.paused = command.paused;
        if (command.paused) this.report();
        break;
    }
    this.wake();
  }

  /** Where the mouse is across the picture, -1 to 1. */
  glance(across: number): void {
    this.glanceAt = clamp(across, -1, 1);
  }

  stop(): void {
    if (this.over) return;
    this.over = true;
    this.report();
    this.watcher.disconnect();
    cancelAnimationFrame(this.request);
  }

  /** Whether there is anything to draw: a view, room for it, and letters to write it in. */
  private get ready(): boolean {
    return (
      this.lettered &&
      !!this.target &&
      this.director.ready &&
      this.parts.stage.width > 0
    );
  }

  /** Draws the next picture, unless one is already on its way. */
  private wake(): void {
    this.stale = true;
    this.livelyUntil = performance.now() + LIVELY;
    if (this.over || this.paused || this.request) return;
    this.last = 0;
    this.request = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    this.request = 0;
    if (this.over || this.paused || !this.ready) return;
    try {
      this.frame(now);
    } catch (error) {
      this.stop();
      this.tell({ type: "failed", message: String(error) });
      return;
    }
    // With motion reduced it is a still between one change and the next.
    if (!this.parts.stage.reduced || this.stale || this.director.tweens.busy)
      this.request = requestAnimationFrame(this.tick);
  };

  private frame(now: number): void {
    const { stage } = this.parts;
    const { director, pace } = this;
    const gap = this.last ? now - this.last : 0;
    const resting = !director.tweens.busy && now > this.livelyUntil;
    if (resting && gap && gap < AT_REST) return;
    this.last = now;
    this.stale = false;

    const started = performance.now();
    const seconds = Math.min(0.05, gap / 1000);
    if (!stage.reduced) stage.time += seconds;
    stage.elapsed = stage.reduced || !this.drawn ? 1 : seconds;
    director.advance(now);
    this.settleFrame(stage.elapsed);
    this.paint();
    if (gap) pace.frame(gap, performance.now() - started);
    if (resting && pace.judge()) this.resize();
    if (!this.drawn) {
      this.drawn = true;
      // Once the browser has put it on the screen.
      requestAnimationFrame(() => this.tell({ type: "drawn" }));
    }
  }

  /** The free part of the screen follows the app's words and the keyboard, a little behind. */
  private settleFrame(seconds: number): void {
    const { state } = this.parts;
    const { target, director } = this;
    if (!target) return;
    const { walking } = director;
    const rate = walking ? 2.4 : director.typing ? 20 : 9;
    const close = this.drawn ? closing(seconds, rate) : 1;
    const bottom = walking ? Math.min(WALKING, target.bottom) : target.bottom;
    const { frame } = state;
    state.frame = {
      ...target,
      top: frame.top + (target.top - frame.top) * close,
      bottom: frame.bottom + (bottom - frame.bottom) * close,
    };
    state.glance += (this.glanceAt - state.glance) * closing(seconds, 5);
  }

  private paint(): void {
    const { stage, state } = this.parts;
    const { ctx, density } = stage;
    if (state.accent !== this.accent) {
      this.accent = state.accent;
      stage.tone = toneOf(state.accent);
    }
    ctx.setTransform(density, 0, 0, density, 0, 0);
    aim(this.parts);
    picture(this.parts);
  }

  private resize(): void {
    const { stage } = this.parts;
    const { canvas } = this;
    stage.width = canvas.clientWidth;
    stage.height = canvas.clientHeight;
    stage.density = Math.min(devicePixelRatio || 1, this.pace.sharpness);
    canvas.width = Math.round(stage.width * stage.density);
    canvas.height = Math.round(stage.height * stage.density);
    this.measure();
    // A canvas goes blank when its size changes, so it is drawn again before anyone sees it.
    if (this.drawn && this.ready) {
      stage.elapsed = 0;
      this.paint();
    }
    this.wake();
  }

  /** How big the house's unit is, and where the middle of the picture is. */
  private measure(): void {
    const { stage } = this.parts;
    if (!this.target) return;
    const { left, right } = this.target;
    const free = stage.width - left - right;
    stage.centre = left + free / 2;
    stage.unit =
      free < WIDE
        ? Math.min(free / 390, 1.15)
        : clamp(Math.min(free / 390, stage.height / 462), 1, 2.4);
  }

  private settle({ place, room }: HouseView): void {
    if (place !== this.place) this.report();
    this.place = place;
    this.tell({ type: "settled", place, room });
  }

  private report(): void {
    const { place } = this;
    const pace = this.pace.report();
    if (place && pace.frames) this.tell({ type: "pace", place, ...pace });
  }
}
