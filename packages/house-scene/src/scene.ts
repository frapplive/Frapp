import { aim } from "./camera";
import { Director, RISES } from "./director";
import { toneOf } from "./draw/colours";
import { clamp, closing } from "./draw/maths";
import { Stage } from "./draw/stage";
import { Framing } from "./framing";
import { Pace } from "./pace";
import { picture } from "./picture";
import { Photos } from "./room/photos";
import type { Parts } from "./scene-parts";
import { phoneUnit, WIDE } from "./stands";
import { type Outside, SceneState } from "./state";
import { sharedPole } from "./street/garden";
import type {
  HouseCommand,
  HouseEvent,
  HouseFrame,
  HousePlace,
  HouseView,
} from "./view";

/** The narrowest the house is ever drawn for. A window can shrink before the app says what is left free in it. */
const NARROWEST = 160;
/** Standing still, the fire and the leaves need no more than 30 pictures a second. */
const AT_REST = 1000 / 34;
/** How long after a command something may still be dropping into place. */
const LIVELY = 1600;
/** How hard the picture is drawn after the free part of the screen: with the keyboard, as you go up to the door, and gently at a walk. */
const PULL = { typing: 24, outside: RISES, still: 14, walking: 7 };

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
  /** The free part of the screen on its way to the target's, and as it is seen from each place outside. */
  private readonly framing = new Framing();
  private readonly outside: Record<Outside, Framing> = {
    street: new Framing(),
    porch: new Framing(),
    words: new Framing(),
  };
  /** Just in from the walk, and not yet where the words are. */
  private arriving = false;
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
    this.director = new Director(
      stage,
      state,
      (view) => this.settle(view),
      () => this.keep(),
    );
    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(canvas);
    canvas.addEventListener("contextrestored", this.again);
    document.addEventListener("visibilitychange", this.again);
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
      case "setting":
        this.parts.state.setting = command.setting;
        break;
      case "finish":
        this.director.finish();
        break;
      case "motion":
        this.parts.stage.reduce(command.reduced);
        if (command.reduced) this.director.finish();
        break;
      case "pause":
        this.paused = command.paused;
        this.last = 0;
        if (command.paused) this.report();
        break;
    }
    this.wake();
  }

  /** Where the mouse is across the picture, -1 to 1. */
  glance(across: number): void {
    this.glanceAt = this.parts.stage.reduced ? 0 : clamp(across, -1, 1);
  }

  /**
   * How far across the canvas the pole a pair of houses share is, in points,
   * and how big the house's unit is, for a page to stand both on it. You sway a
   * little as you look, so it is where the last picture has it: ask again after
   * each one. Null before the first, and for a house that isn't one of a pair.
   */
  pole(): { x: number; unit: number } | null {
    const { stage, state } = this.parts;
    const { pair } = state.setting;
    if (!pair || !this.drawn) return null;
    const [x] = stage.project(sharedPole(pair));
    return { x, unit: stage.unit };
  }

  stop(): void {
    if (this.over) return;
    this.over = true;
    this.report();
    this.watcher.disconnect();
    this.canvas.removeEventListener("contextrestored", this.again);
    document.removeEventListener("visibilitychange", this.again);
    cancelAnimationFrame(this.request);
  }

  /**
   * Back in front of someone. A phone may have thrown away every canvas in the
   * meantime, and the time away is not a picture that came late.
   */
  private readonly again = (): void => {
    if (document.hidden) return;
    this.last = 0;
    this.parts.stage.grain = null;
    this.parts.photos.cutAgain();
    this.wake();
  };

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
    this.attempt(() => this.frame(now));
    // Something in the picture may have asked for the next one already.
    if (this.over || this.request) return;
    // With motion reduced it is a still between one change and the next.
    if (!this.parts.stage.reduced || this.stale || this.director.tweens.busy)
      this.request = requestAnimationFrame(this.tick);
  };

  /** A drawing that can't go on says so, so the app can do without it. */
  private attempt(draw: () => void): void {
    try {
      draw();
    } catch (error) {
      this.stop();
      this.tell({ type: "failed", message: String(error) });
    }
  }

  private frame(now: number): void {
    const { stage } = this.parts;
    const { director, pace } = this;
    const gap = this.last ? now - this.last : 0;
    const resting = !director.tweens.busy && now > this.livelyUntil;
    if (resting && gap && gap < AT_REST) return;
    this.last = now;
    this.stale = false;

    // What sways picks up where it was after a late picture, and what is on its
    // way somewhere is as far along as it would have been.
    if (!stage.reduced) stage.time += Math.min(0.05, gap / 1000);
    stage.elapsed = stage.reduced || !this.drawn ? 1 : gap / 1000;
    director.advance(now);
    this.settleFrame(stage.elapsed);
    this.settleGlance(stage.elapsed);
    // The window has gone to a sharper screen, or this phone needs a less sharp picture.
    if (stage.density !== this.density) this.size();
    this.paint();
    if (gap) pace.frame(gap, resting);
    if (resting) pace.judge();
    if (!this.drawn) {
      this.drawn = true;
      // Once the browser has put it on the screen.
      requestAnimationFrame(() => this.tell({ type: "drawn" }));
    }
  }

  /** The free part of the screen follows the app's words and the keyboard, a little behind. */
  private settleFrame(seconds: number): void {
    const { stage, state } = this.parts;
    const { target, director, framing, outside } = this;
    if (!target) return;
    const { walking, place } = director;
    if (walking) this.arriving = true;
    else if (framing.short(target) < 1) this.arriving = false;
    const pull = this.arriving
      ? PULL.walking
      : place === "street" || place === "porch"
        ? PULL.outside
        : director.typing
          ? PULL.typing
          : PULL.still;
    // Nothing to move from: it is another picture, and nobody sees it yet.
    const still = !this.drawn || stage.reduced || state.before === 1;
    if (still) framing.snap(target);
    else framing.follow(target, seconds, pull);

    /**
     * A place out of sight is where it will be once you go there, so going is
     * one move. The one you are in or going to goes with the words; one you
     * leave stays.
     */
    const keep = (key: Outside, hidden: boolean, here: boolean) => {
      if (still) outside[key].match(framing);
      else if (hidden) outside[key].snap(target);
      else if (here) outside[key].follow(target, seconds, pull);
      state.left[key] = outside[key].of(target);
    };
    keep("street", state.porch === 1, place === "street");
    keep("porch", state.porch === 0, place === "porch");
    keep("words", false, place === "street" || place === "porch");
    state.frame = framing.of(target);
    state.heading = target;
  }

  /** The picture turns after the mouse. */
  private settleGlance(seconds: number): void {
    const { state } = this.parts;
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

  /** The picture on the screen, kept to fade into the next one. */
  private keep(): boolean {
    const { canvas } = this;
    if (!this.drawn || !canvas.width || !canvas.height) return false;
    const kept = document.createElement("canvas");
    kept.width = canvas.width;
    kept.height = canvas.height;
    const ctx = kept.getContext("2d", { alpha: false });
    if (!ctx) return false;
    ctx.drawImage(canvas, 0, 0);
    this.parts.stage.before = kept;
    return true;
  }

  /** Canvas dots to a point: the screen's own, as far as this phone keeps up, and fewer on a page that shows it smaller. */
  private get density(): number {
    const { shown = 1 } = this.parts.state.setting;
    return Math.min(devicePixelRatio || 1, this.pace.sharpness) * shown;
  }

  /** Makes the canvas the size of its box, which leaves it blank. */
  private size(): void {
    const { stage } = this.parts;
    const { canvas } = this;
    stage.width = canvas.clientWidth;
    stage.height = canvas.clientHeight;
    stage.density = this.density;
    // Down, never up: a last dot only partly covered lets a bright line through.
    canvas.width = Math.floor(stage.width * stage.density);
    canvas.height = Math.floor(stage.height * stage.density);
    this.measure();
  }

  private resize(): void {
    if (this.over) return;
    this.size();
    // Drawn again before anyone sees it blank.
    if (this.drawn && this.ready) {
      this.parts.stage.elapsed = 0;
      this.attempt(() => this.paint());
    }
    this.wake();
  }

  /** How big the house's unit is, and where the middle of the picture is. */
  private measure(): void {
    const { stage } = this.parts;
    if (!this.target) return;
    const { left, right } = this.target;
    const free = Math.max(NARROWEST, stage.width - left - right);
    stage.half = free / 2;
    stage.centre = left + stage.half;
    stage.unit =
      free < WIDE
        ? phoneUnit(free)
        : clamp(Math.min(free / 390, stage.height / 462), 1, 2.4);
  }

  private settle({ place, room, letters }: HouseView): void {
    if (place !== this.place) this.report();
    this.place = place;
    this.tell({ type: "settled", place, room, letters });
  }

  private report(): void {
    const { place } = this;
    const pace = this.pace.report();
    if (place && pace.frames) this.tell({ type: "pace", place, ...pace });
  }
}
