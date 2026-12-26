import { beforeEach, describe, expect, it } from "vitest";
import { Director } from "./director";
import { Stage } from "./draw/stage";
import { LETS_GO, SceneState } from "./state";
import { FRAPP_HOUSE, type HouseView } from "./view";

const ROOM: HouseView = { ...FRAPP_HOUSE, place: "room", light: 0.25 };

let stage: Stage;
let state: SceneState;
let director: Director;
let settled: HouseView[];
/** Whether there is a picture on the screen to fade out of. */
let onScreen: boolean;
let now: number;

/** Runs the scene on for `ms`, a picture at a time. */
function run(ms: number, each: () => void = () => {}): void {
  for (const end = now + ms; now < end; now += 16) {
    stage.time = now / 1000;
    director.advance(now);
    each();
  }
}

beforeEach(() => {
  stage = new Stage({} as CanvasRenderingContext2D, "Figtree");
  state = new SceneState();
  settled = [];
  now = 1000;
  onScreen = true;
  director = new Director(
    stage,
    state,
    (view) => settled.push(view),
    () => onScreen,
  );
});

describe("coming in", () => {
  it("shows the first view as it is, with nothing moving", () => {
    director.show({ ...ROOM, name: "Kappa", things: ["rug"], look: "name" });
    expect(state).toMatchObject({
      walk: 1,
      door: 1,
      rug: 1,
      look: "name",
      light: 0.25,
    });
    expect(director.tweens.busy).toBe(false);
    expect(settled).toHaveLength(1);
  });

  it("walks from the street into a room that is ready before the door opens", () => {
    director.show(FRAPP_HOUSE);
    director.show({ ...ROOM, name: "Kappa", things: ["rug", "chairs"] });
    expect(state).toMatchObject({ walk: 0, rug: 1, chairs: 1 });
    expect(state.name).toHaveLength(5);
    run(1500);
    expect(state.walk).toBeGreaterThan(0.2);
    expect(settled).toHaveLength(1);
    run(1500);
    expect(state).toMatchObject({ walk: 1, door: 1 });
    expect(settled.map(({ place }) => place)).toEqual(["street", "room"]);
  });

  it("is on its way from the start to where the eye will rest, so arriving is one move", () => {
    director.show({ ...FRAPP_HOUSE, place: "porch" });
    director.show({ ...ROOM, look: "name" });
    expect(state).toMatchObject({ walk: 0, look: "name" });
    run(2900);
    expect(state.walk).toBe(1);
    expect(director.tweens.busy).toBe(false);
  });

  it("rests on the newest view when one comes on the way in", () => {
    director.show(FRAPP_HOUSE);
    director.show(ROOM);
    run(800);
    director.show({ ...ROOM, look: "you", name: "Zeta" });
    run(3000);
    expect(state).toMatchObject({ walk: 1, look: "you" });
    expect(settled.at(-1)?.look).toBe("you");
  });

  it("is there at once on a tap", () => {
    director.show(FRAPP_HOUSE);
    director.show({ ...ROOM, look: "name" });
    run(100);
    director.finish();
    expect(state).toMatchObject({ walk: 1, door: 1, look: "name" });
    expect(settled.at(-1)?.place).toBe("room");
  });

  it("opens the door into its light for a member signing back in", () => {
    director.show(FRAPP_HOUSE);
    director.show({ ...FRAPP_HOUSE, place: "through" });
    // This is the way in, and no wait.
    run(960);
    expect(state).toMatchObject({ walk: 0, dash: 1 });
    expect(state.flood).toBeGreaterThan(0.95);
    expect(settled.at(-1)?.place).toBe("through");
    // The app isn't there yet: the light holds, and never leaves an empty room.
    run(1200);
    expect(state.flood).toBe(1);
    expect(settled).toHaveLength(2);
  });

  // An Android phone opening the app at the same time drew a picture a second,
  // and went from a shut door straight to the app.
  it("shows the door opening on a phone that draws a picture a second", () => {
    director.show(FRAPP_HOUSE);
    run(100);
    director.show({ ...FRAPP_HOUSE, place: "through" });
    const doors: number[] = [];
    while (settled.length < 2 && doors.length < 20) {
      director.advance((now += 1000));
      doors.push(state.door);
    }
    expect(doors.filter((door) => door > 0 && door < 1)).not.toHaveLength(0);
    expect(doors.length).toBeLessThanOrEqual(5);
    // What moves after it isn't held back.
    director.show({ ...ROOM, light: 1 });
    run(1200);
    expect(state.light).toBe(1);
  });
});

describe("a cut", () => {
  it("fades from the room to the street, and never through the dark", () => {
    director.show(ROOM);
    run(500);
    director.show(FRAPP_HOUSE);
    // The next picture is there from the start, under the last one.
    expect(state).toMatchObject({ walk: 0, before: 1 });
    run(240);
    expect(state.before).toBeGreaterThan(0);
    expect(state.before).toBeLessThan(1);
    expect(settled).toHaveLength(1);
    run(300);
    expect(state.before).toBe(0);
    expect(settled.map(({ place }) => place)).toEqual(["room", "street"]);
  });

  it("has nothing to fade out of before its first picture is on the screen", () => {
    onScreen = false;
    director.show(FRAPP_HOUSE);
    director.show({ ...FRAPP_HOUSE, letters: "KTG" });
    expect(state).toMatchObject({ letters: "KTG", before: 0 });
    expect(settled.at(-1)?.letters).toBe("KTG");
  });

  it("comes up on the newest view, not the one it was for", () => {
    director.show(ROOM);
    director.show(FRAPP_HOUSE);
    run(100);
    director.show({ ...ROOM, room: "council", name: "IFC" });
    run(700);
    expect(state).toMatchObject({ walk: 1, room: "council", before: 0 });
    expect(settled.map(({ place }) => place)).not.toContain("street");
    expect(settled.at(-1)?.room).toBe("council");
  });

  it("changes whose house it is, and nothing else does outside", () => {
    director.show(FRAPP_HOUSE);
    director.show({ ...FRAPP_HOUSE, letters: "KTG" });
    run(100);
    expect(state.before).toBeGreaterThan(0);
    run(600);
    expect(state).toMatchObject({ letters: "KTG", before: 0 });
    director.show({ ...FRAPP_HOUSE, letters: "KTG", place: "porch" });
    run(100);
    expect(state.before).toBe(0);
  });

  it("is what every change of place becomes when motion is reduced", () => {
    stage.reduced = true;
    director.show(FRAPP_HOUSE);
    director.show(ROOM);
    run(700, () => expect([0, 1]).toContain(state.walk));
    expect(state).toMatchObject({ walk: 1, before: 0 });
  });
});

describe("at the door", () => {
  const porch: HouseView = { ...FRAPP_HOUSE, place: "porch", digits: 0 };

  it("lights a code that comes in all at once one digit after another", () => {
    director.show(porch);
    run(100);
    director.show({ ...porch, digits: 6 });
    expect(state.digits).toBe(6);
    const [first = 0, , , , , last = 0] = state.bulbLitAt;
    expect(last - first).toBeCloseTo(0.35);
  });

  it("rattles for each wrong code and puts the lights out", () => {
    director.show({ ...porch, digits: 6 });
    director.show({ ...porch, knocks: 1 });
    expect(state).toMatchObject({ knock: 1, digits: 0 });
    run(760);
    expect(state.knock).toBe(0);
    director.show({ ...porch, digits: 1, knocks: 1 });
    expect(state).toMatchObject({ knock: 0, digits: 1 });
  });

  it.each([false, true])(
    "puts the lights out with the knock, before the code is cleared (motion reduced: %s)",
    (reduced) => {
      stage.reduced = reduced;
      director.show({ ...porch, digits: 6 });
      director.show({ ...porch, digits: 6, knocks: 1 });
      expect(state).toMatchObject({ knock: reduced ? 0 : 1, digits: 0 });
      director.show({ ...porch, digits: 0, knocks: 1 });
      expect(state.digits).toBe(0);
    },
  );
});

describe("a house nobody is home in yet", () => {
  const dark: HouseView = { ...FRAPP_HOUSE, letters: "DR", lit: false };
  const lit: HouseView = { ...dark, lit: true };

  it("wakes at an even pace, and takes 2.6 seconds over it", () => {
    director.show(dark);
    expect(state.awake).toBe(0);
    director.show(lit);
    for (const part of [0.25, 0.5, 0.75]) {
      run(650);
      expect(state.awake).toBeCloseTo(part, 1);
    }
    run(550);
    expect(state.awake).toBeLessThan(1);
    run(200);
    expect(state.awake).toBe(1);
    expect(director.tweens.busy).toBe(false);
  });

  it("is awake at once on a tap, and when motion is reduced", () => {
    director.show(dark);
    director.show(lit);
    run(300);
    director.finish();
    expect(state.awake).toBe(1);
    stage.reduced = true;
    director.show(dark);
    expect(state.awake).toBe(0);
    director.show(lit);
    expect(state.awake).toBe(1);
  });

  it("isn't what the next house is", () => {
    director.show(dark);
    director.show({ ...FRAPP_HOUSE, letters: "LM" });
    expect(state).toMatchObject({ letters: "LM", awake: 1 });
  });
});

describe("the room", () => {
  it("hangs only what is new, and leaves what is up where it is", () => {
    const one = { id: "a", initials: "AB", photo: null };
    director.show({ ...ROOM, people: [one] });
    run(500);
    director.show({ ...ROOM, people: [one, { ...one, id: "b" }] });
    const [a, b] = state.people;
    expect(a?.hungAt).toBeLessThan(0);
    expect(b?.hungAt).toBeGreaterThan(stage.time);
  });

  it("puts your picture up again only when it is a different one", () => {
    const you = { initials: "CC", photo: null, waiting: false };
    director.show({ ...ROOM, you: { ...you, initials: "" } });
    run(500);
    director.show({ ...ROOM, you });
    const up = state.you?.hungAt;
    run(500);
    director.show({ ...ROOM, you: { ...you, initials: "CD" } });
    expect(state.you).toMatchObject({ initials: "CD", hungAt: up });
    director.show({ ...ROOM, you: { ...you, photo: "https://x.test/a.jpg" } });
    expect(state.you?.hungAt).toBeGreaterThan(up ?? 0);
  });

  it("comes to the colour picked", () => {
    director.show(ROOM);
    director.show({ ...ROOM, accent: "#23636E" });
    run(300);
    expect(state.accent).not.toBe("#23636E");
    run(400);
    expect(state.accent).toBe("#23636E");
  });
});

describe("what the room holds", () => {
  const FULL: HouseView = {
    ...ROOM,
    name: "Kappa",
    things: ["rug", "chairs", "mantel", "lamp", "letter"],
    frames: true,
    flags: true,
    school: "Cyprus-Rhodes",
  };

  it("is only what the new view says when you walk in from a house that held more", () => {
    director.show(FULL);
    director.show({ ...FULL, place: "street" });
    run(1000);
    director.show({ ...ROOM, room: "council" });
    run(4000);
    expect(state).toMatchObject({
      walk: 1,
      rug: 0,
      chairs: 0,
      lamp: 0,
      mantel: 0,
      letter: 0,
      frames: 0,
      flags: 0,
      school: "",
    });
    expect(state.name).toHaveLength(0);
  });

  it("is all up at once when motion is reduced half way through", () => {
    director.show(ROOM);
    run(100);
    director.show({
      ...ROOM,
      name: "Alpha Beta Gamma",
      frames: true,
      council: "IFC",
    });
    stage.reduce(true);
    for (const letter of state.name)
      expect(letter.born).toBeLessThan(stage.time);
    expect(state.framesAt).toBeLessThan(stage.time);
    expect(stage.time - state.councilAt).toBeGreaterThan(1);
  });

  it("doesn't hang your picture again when only its address is new", () => {
    const you = { initials: "CC", photo: "https://a/1", waiting: false };
    director.show({ ...ROOM, you });
    run(100);
    director.show({ ...ROOM, you: { ...you, photo: "https://a/1?t=2" } });
    expect(state.you).toMatchObject({ photo: "https://a/1?t=2" });
    const hungAt = state.you?.hungAt as number;
    expect(hungAt).toBeLessThan(0);
    director.show({ ...ROOM, you: { ...you, photo: null } });
    expect(state.you?.hungAt).toBeGreaterThan(hungAt);
  });
});

describe("what is taken down", () => {
  const UP: HouseView = {
    ...ROOM,
    school: "Cyprus-Rhodes",
    plaque: { title: "Epsilon Chi", line: "" },
    council: "IFC",
    frames: true,
    people: [{ id: "a", initials: "AB", photo: null }],
    you: { initials: "CC", photo: null, waiting: false },
  };

  it("lets go of the wall for a moment, and is no longer up", () => {
    director.show(UP);
    run(500);
    director.show(ROOM);
    expect(state).toMatchObject({ school: "", plaque: null, you: null });
    expect(state.taken).toMatchObject({
      school: { what: "Cyprus-Rhodes" },
      plaque: { what: { title: "Epsilon Chi" } },
      council: { what: "IFC" },
      people: { what: [{ initials: "AB" }] },
      you: { what: { initials: "CC" } },
    });
    expect(state.frames).toBe(1);
    run(250);
    expect(state.frames).toBe(0);
  });

  it("is gone at once when motion is reduced", () => {
    stage.reduced = true;
    director.show(UP);
    director.show(ROOM);
    expect(state.frames).toBe(0);
    for (const taken of Object.values(state.taken))
      expect(stage.time - taken.at).toBeGreaterThan(LETS_GO);
  });
});

describe("the name", () => {
  it("is hung without its punctuation, and printed with it", () => {
    const name = "Cyprus-Rhodes Council, Inc.";
    const up = () => state.name.map(({ character }) => character).join("");
    director.show({ ...ROOM, name });
    expect(up()).toBe("Cyprus Rhodes Council Inc");
    director.show({ ...ROOM, room: "council", name });
    run(700);
    expect(up()).toBe(name);
  });
});
