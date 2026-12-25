import { type Ease, ease, lerp } from "./maths";

type Tween = {
  key: string;
  step: (t: number) => void;
  length: number;
  delay: number;
  curve: Ease;
  startedAt: number | null;
  done: () => void;
};

/**
 * Values on their way somewhere. One key moves once at a time: a new move
 * takes over from wherever the last one had got to.
 */
export class Tweens {
  private running: Tween[] = [];

  get busy(): boolean {
    return this.running.length > 0;
  }

  /** Moves `owner[key]` to `to`. `done` runs when it arrives, not if it is taken over. */
  move<Owner extends object, Key extends keyof Owner & string>(
    owner: Owner & Record<Key, number>,
    key: Key,
    to: number,
    length: number,
    {
      curve = ease.inOut,
      delay = 0,
      done = () => {},
    }: { curve?: Ease; delay?: number; done?: () => void } = {},
  ): void {
    this.running = this.running.filter((tween) => tween.key !== key);
    const values: Record<string, number> = owner;
    if (length <= 0) {
      values[key] = to;
      done();
      return;
    }
    let from: number | null = null;
    this.running.push({
      key,
      length,
      delay,
      curve,
      startedAt: null,
      done,
      step: (t) => {
        from ??= values[key] ?? to;
        values[key] = lerp(from, to, t);
      },
    });
  }

  /** On to `now`, in milliseconds. */
  advance(now: number): void {
    const arrived: Tween[] = [];
    this.running = this.running.filter((tween) => {
      tween.startedAt ??= now + tween.delay;
      if (now < tween.startedAt) return true;
      const t = Math.min(1, (now - tween.startedAt) / tween.length);
      tween.step(tween.curve(t));
      if (t < 1) return true;
      arrived.push(tween);
      return false;
    });
    // After the list is settled: arriving often starts the next move.
    arrived.forEach((tween) => tween.done());
  }

  /** Everything to where it was going, now. */
  finish(): void {
    const all = this.running;
    this.running = [];
    all.forEach((tween) => {
      tween.step(1);
      tween.done();
    });
  }

  /** Everything stops where it is. */
  drop(): void {
    this.running = [];
  }
}
