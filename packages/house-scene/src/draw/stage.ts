import { type Tone, toneOf } from "./colours";
import { clamp, ease, lerp } from "./maths";

/** A point in the street: across, down, and away from you, in the house's own units. */
export type Point = readonly [x: number, y: number, z: number];

/** A colour at a place along a gradient; a bare colour is spread evenly. */
export type Stop = string | readonly [at: number, colour: string];

/** The lens: how strongly things shrink with distance. */
const LENS = 500;
/** Longer than anything waits its turn to go up, and takes to get there, in seconds. */
const WAITS = 5;

/**
 * The canvas with a camera in front of it. Everything is drawn as flat sheets
 * standing at a depth (`plane`) or lying in it (`quad`), which is what makes
 * paper look deep when you walk into it.
 */
export class Stage {
  width = 390;
  height = 760;
  /** Canvas dots to a point. */
  density = 2;
  /** How big the house's own unit is, before distance. */
  unit = 1;
  /** Where the middle of the free part of the screen is. */
  centre = 195;
  /** From there to each side of it, in points. */
  half = 195;
  /**
   * Where you stand, and the line on the screen your eye is level with. `zoom`
   * is under 1 where a small screen needs a wider lens to take in the room.
   */
  readonly eye = { x: 180, y: 193, z: -435, level: 360, zoom: 1 };
  /** The chapter's colour, as it is now. */
  tone: Tone = toneOf("#C9A227");
  /** Seconds the scene has been running, for anything that sways. */
  time = 0;
  /** Seconds since the last picture; 0 for a still. */
  elapsed = 0;
  reduced = false;
  /** The tooth of the paper, laid over everything. Made again when a phone throws it away. */
  grain: HTMLCanvasElement | null = null;
  /** The last picture, while it fades into the next one. */
  before: HTMLCanvasElement | null = null;

  constructor(
    public ctx: CanvasRenderingContext2D,
    /** The family the letters on the wall are set in. */
    readonly family: string,
  ) {}

  /** The device's own letters stand in for what the family hasn't got, such as Greek. */
  font(weight: number, size: number): string {
    return `${weight} ${size}px ${this.family}, system-ui, sans-serif`;
  }

  /** Less motion, or as much as there was. */
  reduce(reduced: boolean): void {
    // Time stands still from here, so what was waiting its turn to go up goes up now.
    if (reduced && !this.reduced) this.time += WAITS;
    this.reduced = reduced;
  }

  /** Words down the left, on a computer, and the picture beside them. */
  get beside(): boolean {
    return this.centre > this.half;
  }

  /** One of the house's units in points, `z` away. */
  scaleAt(z: number): number {
    return (LENS * this.unit * this.eye.zoom) / (z - this.eye.z);
  }

  /** The distance at which one unit is `scale` points, and the other way round. */
  distanceFor(scale: number): number {
    return (LENS * this.unit) / scale;
  }

  project([x, y, z]: Point): readonly [x: number, y: number, scale: number] {
    const scale = this.scaleAt(z);
    return [
      this.centre + (x - this.eye.x) * scale,
      this.eye.level + (y - this.eye.y) * scale,
      scale,
    ];
  }

  /** Moves the canvas to the depth `z`, in the house's units. */
  private enter(z: number): void {
    const scale = this.scaleAt(z);
    this.ctx.translate(
      this.centre - this.eye.x * scale,
      this.eye.level - this.eye.y * scale,
    );
    this.ctx.scale(scale, scale);
  }

  /** Draws a sheet that faces you, `z` away. It thins out as you come within three times `near`. */
  plane(z: number, draw: () => void, near = 7): void {
    const distance = z - this.eye.z;
    if (distance <= near) return;
    this.ctx.save();
    this.enter(z);
    this.ctx.globalAlpha *= clamp((distance - near) / (near * 2));
    draw();
    this.ctx.restore();
  }

  /** Draws in screen points, but only inside `shape`, which stands `z` away. */
  through(z: number, shape: Path2D, draw: () => void): void {
    this.ctx.save();
    this.enter(z);
    this.ctx.clip(shape);
    this.ctx.setTransform(this.density, 0, 0, this.density, 0, 0);
    draw();
    this.ctx.restore();
  }

  /** Fills a sheet lying in depth: a wall, a floor, an open door. */
  quad(points: readonly Point[], fill: string | CanvasGradient): void {
    const seen = this.inFront(points);
    if (seen.length < 3) return;
    const { ctx } = this;
    ctx.beginPath();
    seen.forEach((point, i) => {
      const [x, y] = this.project(point);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  /** A sheet lying flat, seen from above. */
  floor(
    x0: number,
    x1: number,
    y: number,
    z0: number,
    z1: number,
    fill: string,
  ): void {
    this.quad(
      [
        [x0, y, z0],
        [x1, y, z0],
        [x1, y, z1],
        [x0, y, z1],
      ],
      fill,
    );
  }

  /** A sheet standing edge on to you, like the walls you walk between. */
  side(
    x: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    fill: string,
  ): void {
    this.quad(
      [
        [x, y0, z0],
        [x, y0, z1],
        [x, y1, z1],
        [x, y1, z0],
      ],
      fill,
    );
  }

  /** The part of a sheet that is in front of you: what is behind the eye can't be projected. */
  private inFront(points: readonly Point[], near = 4): Point[] {
    const limit = this.eye.z + near;
    const seen: Point[] = [];
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length] as Point;
      if (a[2] >= limit) seen.push(a);
      if (a[2] >= limit !== b[2] >= limit) {
        const t = (limit - a[2]) / (b[2] - a[2]);
        seen.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), limit]);
      }
    });
    return seen;
  }

  linear(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    ...stops: Stop[]
  ): CanvasGradient {
    return withStops(this.ctx.createLinearGradient(x0, y0, x1, y1), stops);
  }

  radial(
    x: number,
    y: number,
    radius: number,
    ...stops: Stop[]
  ): CanvasGradient {
    return withStops(
      this.ctx.createRadialGradient(x, y, 0, x, y, radius),
      stops,
    );
  }

  /** A pool of light laid over what is there. */
  glow(x: number, y: number, radius: number, ...stops: Stop[]): void {
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = this.radial(x, y, radius, ...stops);
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  /** How far something put up at `at` has come, 0 to 1, past its place and back. */
  arrive(at: number, seconds = 0.34): number {
    return this.reduced ? 1 : ease.back(clamp((this.time - at) / seconds));
  }

  dot(x: number, y: number, radius: number, fill: string): void {
    const { ctx } = this;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  /** The largest size up to `size` at which `text` fits `room`; leaves the font set to it. */
  fit(text: string, weight: number, size: number, room: number): number {
    this.ctx.font = this.font(weight, size);
    const wide = this.ctx.measureText(text).width;
    if (wide <= room) return size;
    const smaller = (size * room) / wide;
    this.ctx.font = this.font(weight, smaller);
    return smaller;
  }
}

function withStops(gradient: CanvasGradient, stops: Stop[]): CanvasGradient {
  stops.forEach((stop, i) => {
    if (typeof stop === "string")
      gradient.addColorStop(i / (stops.length - 1), stop);
    else gradient.addColorStop(stop[0], stop[1]);
  });
  return gradient;
}
