/** How sharp the picture may be drawn, in dots to a point, sharpest first. */
const SHARPNESS = [2.5, 1.75, 1.25] as const;
/**
 * Milliseconds between pictures that no power saving explains: iOS holds a page
 * at 30 a second, which is 33. How long our own code takes says nothing, since
 * most of a picture's cost is filling it in, and that is what sharpness changes.
 */
const SLOW = 40;
/** A picture this late is seen as a hitch. */
const LATE = 50;
/** How many pictures it takes to judge by. */
const ENOUGH = 60;
const ENOUGH_MOVING = 30;

const middle = (values: number[]): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * Keeps the picture smooth on a slow phone by drawing it less sharply, never
 * less often. Judged only while the scene stands still, so the change is never
 * seen in the middle of a move, but by how it kept up while it moved too.
 */
export class Pace {
  private level = 0;
  private atRest: number[] = [];
  private moving: number[] = [];
  private tried = false;
  private count = { frames: 0, slow: 0, worst: 0 };

  get sharpness(): number {
    return SHARPNESS[this.level] as number;
  }

  /** One picture, `gap` milliseconds after the last one. */
  frame(gap: number, resting: boolean): void {
    this.count.frames++;
    if (gap > LATE) this.count.slow++;
    this.count.worst = Math.max(this.count.worst, gap);
    const gaps = resting ? this.atRest : this.moving;
    gaps.push(gap);
    if (gaps.length > ENOUGH) gaps.shift();
  }

  /** Draws less sharply if it has been slow, and says whether that changed. */
  judge(): boolean {
    const { atRest, moving } = this;
    const [rested, moved] = [
      atRest.length >= ENOUGH,
      moving.length >= ENOUGH_MOVING,
    ];
    if ((rested && middle(atRest) > SLOW) || (moved && middle(moving) > SLOW))
      return this.move(this.level + 1);
    // The phone was busy with something else before: one more try at sharper.
    if (this.level && !this.tried && rested && moved) {
      this.tried = true;
      return this.move(this.level - 1);
    }
    return false;
  }

  /** How it has run since the last time this was asked. */
  report(): { frames: number; slow: number; worst: number; density: number } {
    const { count } = this;
    this.count = { frames: 0, slow: 0, worst: 0 };
    return {
      ...count,
      worst: Math.round(count.worst),
      density: this.sharpness,
    };
  }

  private move(level: number): boolean {
    this.atRest = [];
    this.moving = [];
    if (level < 0 || level >= SHARPNESS.length) return false;
    this.level = level;
    return true;
  }
}
