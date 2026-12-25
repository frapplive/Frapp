import { type Follower, follow } from "./draw/maths";
import type { HouseFrame } from "./view";

/** The free part of the screen's top and bottom, on their way to where the app's words and the keyboard are. */
export class Framing {
  private readonly top: Follower = { at: 0, speed: 0 };
  private readonly bottom: Follower = { at: 0, speed: 0 };

  /** A little behind the words; `pull` is how hard it goes after them. */
  follow(target: HouseFrame, seconds: number, pull: number): void {
    follow(this.top, target.top, seconds, pull);
    follow(this.bottom, target.bottom, seconds, pull);
  }

  /** There, with nothing moving. */
  snap({ top, bottom }: HouseFrame): void {
    Object.assign(this.top, { at: top, speed: 0 });
    Object.assign(this.bottom, { at: bottom, speed: 0 });
  }

  /** Where `other` is, going as fast. */
  match(other: Framing): void {
    Object.assign(this.top, other.top);
    Object.assign(this.bottom, other.bottom);
  }

  /** How far its bottom still has to go. */
  short(target: HouseFrame): number {
    return Math.abs(this.bottom.at - target.bottom);
  }

  /** As the app would have given it. */
  of(target: HouseFrame): HouseFrame {
    return { ...target, top: this.top.at, bottom: this.bottom.at };
  }
}
