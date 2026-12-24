import { mixHex } from "@repo/color";
import type { Stage } from "./draw/stage";
import { type Ease, ease, following } from "./draw/maths";
import { Tweens } from "./draw/tweens";
import { onPennants } from "./letters";
import { LETS_GO, LONG_AGO, type OnTheWall, SceneState } from "./state";
import type { HouseLook, HousePlace, HouseThing, HouseView } from "./view";

/**
 * What the eye rests on, on the wall: its middle, and the line that is as far
 * down as you see of the wall up close, so nothing under it is cut in half.
 * That is over the crest on the mantel, and for your own frame under its
 * shelf. Your card has a place of its own (`camera.ts`).
 */
const LOOKS: Record<
  Exclude<HouseLook, "seat">,
  readonly [y: number, foot: number]
> = {
  name: [66, 149],
  banner: [73, 149],
  wall: [84, 149],
  you: [138, 172],
};

/** How each thing comes in: how long it takes, and how long after it was asked for. */
const THINGS: Record<
  HouseThing,
  { length: number; delay: number; curve: Ease }
> = {
  rug: { length: 900, delay: 200, curve: ease.inOut },
  chairs: { length: 620, delay: 0, curve: ease.line },
  mantel: { length: 620, delay: 0, curve: ease.line },
  lamp: { length: 520, delay: 120, curve: ease.line },
  letter: { length: 360, delay: 0, curve: ease.line },
};

/** From the street to standing in the room. The app hides its words for as long. */
const WALK = 2600;
const CUT = 240;
/** The eye going from one thing to another. */
const GLANCE = 420;
/** Up to the porch and back: as hard as the dark under the words follows them, so it never gets to the door before the house has moved. */
export const RISES = 14;
const TO_THE_PORCH = 620;
/** How long the way in takes for a member signing back in. */
const THROUGH = 860;
/** A door rattled against its lock. */
const RATTLE = 720;

const isOutside = (place: HousePlace): boolean =>
  place === "street" || place === "porch";

/**
 * Takes the scene from what it shows to what a view says. You walk in through
 * the door; every other change of place is a cut, because there is no way back
 * out that means anything.
 */
export class Director {
  readonly tweens = new Tweens();
  private view: HouseView | null = null;
  /** The last view to come while the scene was being changed behind the veil. */
  private waiting: HouseView | null = null;
  private goingIn = false;
  private readonly dye = { from: "", to: "", t: 1 };

  constructor(
    private readonly stage: Stage,
    private readonly state: SceneState,
    /** You are standing where the view says. */
    private readonly settled: (view: HouseView) => void,
  ) {}

  /** Whether there is a view to draw. */
  get ready(): boolean {
    return this.view !== null;
  }

  /** Whether something is being typed, so the picture keeps up with the keyboard. */
  get typing(): boolean {
    return this.view?.look != null;
  }

  /** On the way in. */
  get walking(): boolean {
    return this.goingIn;
  }

  /** The veil is coming down over what is about to change. */
  get cutting(): boolean {
    return this.waiting !== null;
  }

  /** Where you stand, or are on your way to. */
  get place(): HousePlace {
    return this.view?.place ?? "street";
  }

  show(next: HouseView): void {
    const { view } = this;
    if (this.waiting) {
      this.waiting = next;
      return;
    }
    if (!view) {
      this.arrange(next);
      this.settled(next);
      return;
    }
    if (this.mustCut(view, next)) {
      this.cutTo(next);
      return;
    }
    this.view = next;
    if (isOutside(view.place) && !isOutside(next.place)) {
      this.goIn(view, next);
      return;
    }
    if (isOutside(next.place)) this.atTheDoor(view, next);
    this.furnish(view, next, false);
  }

  /** On to `now`, in milliseconds. */
  advance(now: number): void {
    this.tweens.advance(now);
    const { from, to, t } = this.dye;
    if (to) this.state.accent = t < 1 ? mixHex(from, to, t) : to;
  }

  /** A tap: be there now. */
  finish(): void {
    // Arriving can start the next move, such as the veil coming off after a cut.
    for (let i = 0; i < 3 && this.tweens.busy; i++) this.tweens.finish();
  }

  private mustCut(from: HouseView, to: HouseView): boolean {
    const moved = from.place !== to.place;
    if (this.stage.reduced && moved) return true;
    if (from.place === "through") return moved;
    if (isOutside(to.place))
      return !isOutside(from.place) || from.letters !== to.letters;
    return !isOutside(from.place) && (moved || from.room !== to.room);
  }

  private cutTo(next: HouseView): void {
    this.waiting = next;
    this.go("veil", 1, CUT, {
      always: true,
      done: () => {
        const view = this.waiting ?? next;
        this.waiting = null;
        this.tweens.drop();
        this.arrange(view);
        this.state.veil = 1;
        this.go("veil", 0, CUT, {
          always: true,
          done: () => this.settled(view),
        });
      },
    });
  }

  /** Everything as the view says, with nothing moving. */
  private arrange(view: HouseView): void {
    const { state } = this;
    this.view = view;
    this.goingIn = false;
    Object.assign(state, new SceneState(), {
      frame: state.frame,
      glance: state.glance,
      letters: view.letters,
      room: view.room,
      porch: view.place === "porch" ? 1 : 0,
      bulbs: view.digits === null ? 0 : 1,
      digits: view.digits ?? 0,
      bulbLitAt: state.bulbLitAt.map(() => LONG_AGO),
      walk: view.place === "room" ? 1 : 0,
      door: isOutside(view.place) ? 0 : 1,
      dash: view.place === "through" ? 1 : 0,
      flood: view.place === "through" ? 1 : 0,
    });
    this.furnish(null, view, true);
    state.blank = state.name.length ? 0 : 1;
  }

  /** The code was right, or Apple or Google said yes: the door opens. */
  private goIn(from: HouseView, next: HouseView): void {
    const { state } = this;
    this.go("bulbs", 0, 500);
    if (next.place === "through") {
      this.go("door", 1, 420);
      this.go("flood", 1, 560, { curve: ease.soft, delay: 200 });
      this.go("dash", 1, THROUGH, {
        curve: ease.line,
        delay: 80,
        done: () => this.settled(next),
      });
      return;
    }
    // The room is ready before the door is open, and so is where you will
    // stand in it: the walk ends there, with nothing left to move once you are in.
    this.goingIn = true;
    state.room = next.room;
    this.furnish(from, next, true);
    state.blank = state.name.length ? 0 : 1;
    this.go("door", 1, 700);
    this.go("walk", 1, WALK, {
      curve: ease.line,
      delay: 200,
      done: () => {
        this.goingIn = false;
        this.settled(this.view ?? next);
      },
    });
  }

  private atTheDoor(from: HouseView, to: HouseView): void {
    const { state } = this;
    if (from.place !== to.place)
      this.go("porch", to.place === "porch" ? 1 : 0, TO_THE_PORCH, {
        curve: following(RISES, TO_THE_PORCH / 1000),
        done: () => this.settled(to),
      });
    if (from.digits !== to.digits) {
      if (to.digits === null) this.go("bulbs", 0, 260);
      else if (from.digits === null)
        this.go("bulbs", 1, 500, { curve: ease.soft, delay: 180 });
      const digits = to.digits ?? 0;
      // A code that is filled in all at once lights them one after another.
      for (let i = state.digits; i < digits; i++)
        state.bulbLitAt[i] = this.now + (i - state.digits) * 0.07;
      if (to.digits !== null) state.digits = digits;
    }
    if (to.knocks > from.knocks) {
      // Every light goes out with the knock: left on, they look like a yes.
      state.digits = 0;
      if (this.stage.reduced) return;
      state.knock = 1;
      this.go("knock", 0, RATTLE, { curve: ease.line });
    }
  }

  /** What the room holds. `from` is null for a room that is seen for the first time. */
  private furnish(
    from: HouseView | null,
    to: HouseView,
    instant: boolean,
  ): void {
    const { state } = this;
    const now = instant ? LONG_AGO : this.now;
    const go: Director["go"] = (key, value, length, more) =>
      this.go(key, value, instant ? 0 : length, instant ? {} : more);
    /** What was up lets go of the wall, unless nobody could see it. */
    const take = <Key extends keyof OnTheWall>(
      key: Key,
      what: OnTheWall[Key] | null,
    ) => {
      if (what && !instant)
        Object.assign(state.taken, { [key]: { what, at: now } });
    };

    if (from?.accent !== to.accent) {
      Object.assign(this.dye, { from: state.accent, to: to.accent, t: 0 });
      // Outside there is nothing being picked, so nothing to watch change.
      const watched = !instant && !isOutside(to.place) && !this.stage.reduced;
      this.tweens.move(this.dye, "t", 1, watched ? 600 : 0);
      if (watched) this.gust(0.5, 900);
    }
    if (from?.light !== to.light) {
      const full = to.light === 1;
      go("light", to.light, full ? 1100 : 500, {
        curve: full ? ease.soft : ease.inOut,
      });
      if (full && !instant) this.gust(1, 1500);
    }

    // A banner is printed, so it can say anything; a pennant is for a letter.
    state.spell(to.room === "chapter" ? onPennants(to.name) : to.name, now);
    if (from?.school !== to.school) {
      if (!from?.school) state.schoolAt = now;
      if (!to.school) take("school", state.school);
      state.school = to.school;
    }
    if (!to.plaque) {
      take("plaque", state.plaque);
      state.plaque = null;
    } else {
      // The plaque follows the school when both come from one pick.
      if (!from?.plaque) state.plaqueAt = now + (from?.school ? 0 : 0.16);
      state.plaque = to.plaque;
    }

    if ((from?.frames ?? false) !== to.frames) {
      go("frames", to.frames ? 1 : 0, to.frames ? 0 : LETS_GO * 1000);
      if (to.frames) state.framesAt = now + 0.25;
    }
    if (to.people.length < state.people.length) take("people", state.people);
    const up = new Map(
      state.people.map((person) => [person.id, person.hungAt]),
    );
    let hung = 0;
    state.people = to.people.map((person) => ({
      ...person,
      hungAt: up.get(person.id) ?? now + 0.25 + hung++ * 0.045,
    }));
    if (from?.you !== to.you) {
      const was = state.you;
      // A picture gets a new address every half hour, so an address is no news.
      const isUp = ({
        photo,
        initials,
        waiting,
      }: NonNullable<HouseView["you"]>) =>
        photo ? "photo" : waiting || !initials ? null : "initials";
      const stays = !!was && !!to.you && isUp(was) === isUp(to.you);
      if (!stays) take("you", was);
      state.you = to.you && {
        ...to.you,
        hungAt: stays ? was.hungAt : now,
      };
    }

    for (const thing of Object.keys(THINGS) as HouseThing[]) {
      const has = to.things.includes(thing);
      if ((from?.things.includes(thing) ?? false) === has) continue;
      const { length, delay, curve } = THINGS[thing];
      if (!has) go(thing, 0, 300);
      // A council's six chairs take longer than two armchairs.
      else if (thing === "chairs" && to.room === "council")
        go(thing, 1, 900, { curve, delay: 300 });
      else go(thing, 1, length, { curve, delay });
    }

    if (from?.council !== to.council) {
      take("council", state.council);
      state.council = to.council;
      state.councilAt = now;
    }
    if (from?.seat !== to.seat) {
      if (!from?.seat) state.seatAt = now;
      if (!to.seat) take("seat", state.seat);
      state.seat = to.seat;
      go("seated", to.seat ? 1 : 0, GLANCE);
    }
    if ((from?.flags ?? false) !== to.flags)
      go("flags", to.flags ? 1 : 0, 1500, { curve: ease.line });

    this.rest(from?.look ?? null, to.look, instant);
  }

  /** The eye closes in on what is being typed, or takes in the whole wall again. */
  private rest(
    from: HouseLook | null,
    to: HouseLook | null,
    instant: boolean,
  ): void {
    if (from === to) return;
    const length = instant ? 0 : GLANCE;
    this.go("atSeat", to === "seat" ? 1 : 0, length, { curve: ease.soft });
    // The eye goes from here to your card, wherever here is.
    if (to === "seat") return;
    // Away from your card the wall is out of sight until the eye turns to it.
    const turn = this.state.atSeat === 1 ? 0 : length;
    if (to) {
      const [y, foot] = LOOKS[to];
      // From one field to the next the eye travels; from the whole wall it closes in.
      const { look, close } = this.state;
      const travel = look > 0 || (close?.at ?? 0) > 0.01 ? turn : 0;
      this.go("lookY", y, travel);
      this.go("lookFoot", foot, travel);
    }
    this.go("look", to ? 1 : 0, turn);
  }

  private gust(strength: number, length: number): void {
    if (this.stage.reduced) return;
    this.state.gust = strength;
    this.go("gust", 0, length, { curve: ease.out });
  }

  /** Now, for something being put up. With motion reduced it went up long ago. */
  private get now(): number {
    return this.stage.reduced ? LONG_AGO : this.stage.time;
  }

  private go(
    key: NumberKey,
    to: number,
    length: number,
    {
      always = false,
      ...more
    }: {
      curve?: Ease;
      delay?: number;
      done?: () => void;
      /** The veil fades even when motion is reduced: it is what motion is reduced to. */
      always?: boolean;
    } = {},
  ): void {
    this.tweens.move(
      this.state,
      key,
      to,
      this.stage.reduced && !always ? 0 : length,
      more,
    );
  }
}

/** The parts of the state that are numbers, so they can be on their way somewhere. */
type NumberKey = {
  [Key in keyof SceneState]: SceneState[Key] extends number ? Key : never;
}[keyof SceneState] &
  string;
