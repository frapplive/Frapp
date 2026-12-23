/** How sharp the picture may be drawn, in dots to a point, sharpest first. */
const SHARPNESS = [2.5, 1.75, 1.25] as const;
/** Milliseconds one picture may take to draw, of the 16 a smooth one has. */
const SLOW_WORK = 12;
/** Milliseconds between pictures that no power saving explains: iOS holds a page at 30 a second. */
const SLOW_GAP = 50;
const ENOUGH = 60;

const middle = (values: number[]): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

/**
 * Keeps the picture smooth on a slow phone by drawing it less sharply, never
 * less often. Judged only while the scene stands still, so the change is never
 * seen in the middle of a move.
 */
export class Pace {
  private level = 0;
  private works: number[] = [];
  private gaps: number[] = [];
  private tried = false;
  private count = { frames: 0, slow: 0, worst: 0 };

  get sharpness(): number {
    return SHARPNESS[this.level] as number;
  }

  /** One picture: how long after the last one, and how long it took to draw. */
  frame(gap: number, work: number): void {
    this.count.frames++;
    if (gap > SLOW_GAP) this.count.slow++;
    this.count.worst = Math.max(this.count.worst, gap);
    this.gaps.push(gap);
    this.works.push(work);
    if (this.gaps.length > ENOUGH) {
      this.gaps.shift();
      this.works.shift();
    }
  }

  /** Whether the sharpness changed. */
  judge(): boolean {
    if (this.gaps.length < ENOUGH) return false;
    const work = middle(this.works);
    if (work > SLOW_WORK || middle(this.gaps) > SLOW_GAP)
      return this.move(this.level + 1);
    // The phone was busy with something else before: one more try at sharper.
    if (this.level && !this.tried && work < SLOW_WORK / 3) {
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
    this.gaps = [];
    this.works = [];
    if (level < 0 || level >= SHARPNESS.length) return false;
    this.level = level;
    return true;
  }
}
