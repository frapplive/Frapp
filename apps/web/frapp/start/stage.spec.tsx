import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FRAPP_HOUSE,
  type HouseFrame,
  type HouseView,
} from "@repo/house-scene/view";
import { setRecorder } from "@repo/observability/identified-posthog";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import { size, space, startShade, timing } from "@repo/theme/tokens";
import { START_WORDS } from "@repo/validation";
import { type Away, AwayProvider } from "./away";
import { useContentReady } from "../ui/content-ready";
import { TextField } from "@repo/ui/web/field";
import { FieldRelay, Stage, WithResults } from "./stage";
import { leaveForProvider } from "./walk-in";
import { Says, TermsLine } from "./words";

const house = vi.hoisted(() => ({
  arrived: true,
  hurry: vi.fn(),
  view: null as HouseView | null,
  free: null as HouseFrame | null,
}));
vi.mock("next/navigation", () => ({ usePathname: () => null }));
vi.mock("../house/house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: (view: HouseView, free: HouseFrame | null) => {
    Object.assign(house, { view, free });
    return { arrived: house.arrived, hurry: house.hurry };
  },
  useHouseStage: () => "up",
}));

const ROOM: HouseView = { ...FRAPP_HOUSE, place: "room", look: "name" };
const VIEWPORT = Object.assign(new EventTarget(), {
  scale: 1,
  offsetTop: 0,
  height: 800,
});

/** A window this size, with a phone's keyboard over `keyboard` of it. */
function windowIs(width: number, height: number, keyboard = 0) {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  VIEWPORT.height = height - keyboard;
  act(() => void VIEWPORT.dispatchEvent(new Event("resize")));
}
/** Whether the words' own block is faded out. */
const away = () =>
  screen
    .getByText("Words")
    .closest(".fr\\:transition-opacity")!
    .classList.contains("fr:opacity-hidden");

beforeEach(() => {
  house.arrived = true;
  house.hurry.mockClear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/join");
  vi.stubGlobal("visualViewport", VIEWPORT);
  windowIs(390, 800);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a step over the house on the web", () => {
  it("is told to a screen reader as it comes up, unless it puts you in a field", () => {
    const { rerender } = render(
      <Stage step="one" label="First" view={FRAPP_HOUSE}>
        Words
      </Stage>,
    );
    expect(screen.getByRole("main", { name: "First" })).toHaveFocus();
    rerender(
      <Stage step="two" label="Second" view={FRAPP_HOUSE}>
        <input autoFocus aria-label="Name" />
      </Stage>,
    );
    expect(screen.getByLabelText("Name")).toHaveFocus();
  });

  it("keeps the words back on the walk into a room, and a press gets you there", () => {
    house.arrived = false;
    const step = () => (
      <Stage step="name" label="Name" view={ROOM}>
        <p>Words</p>
      </Stage>
    );
    const { rerender } = render(step());
    expect(away()).toBe(true);
    fireEvent.pointerDown(screen.getByRole("main"), { isPrimary: true });
    expect(house.hurry).toHaveBeenCalledOnce();
    house.arrived = true;
    rerender(step());
    expect(away()).toBe(false);
  });

  it("keeps the keyboard and a screen reader out of words that are out of sight, then starts in the field", () => {
    house.arrived = false;
    const step = () => (
      <Stage step="find" label="Find" view={ROOM} back={() => undefined}>
        <TextField aria-label="Name" autoFocus />
      </Stage>
    );
    const { rerender } = render(step());
    const field = screen.getByLabelText("Name");
    const reached = () =>
      [field, screen.getByRole("button", { name: START_WORDS.back })].filter(
        (one) => !one.closest("[inert]"),
      );
    expect(reached()).toEqual([]);
    // A browser takes it from an inert part of the page; jsdom doesn't.
    act(() => field.blur());
    house.arrived = true;
    rerender(step());
    expect(reached()).toHaveLength(2);
    expect(field).toHaveFocus();
  });

  it("has its words up at once on the street, however long the house takes", () => {
    house.arrived = false;
    render(
      <Stage step="ways" label="Sign in" view={FRAPP_HOUSE}>
        <p>Words</p>
      </Stage>,
    );
    expect(away()).toBe(false);
  });

  it("tells the house beside it how far the buttons in the corners come", () => {
    windowIs(1160, 740);
    render(
      <Stage step="ways" label="Sign in" view={FRAPP_HOUSE}>
        <p>Words</p>
      </Stage>,
    );
    const { right, corners } = house.free!;
    expect(right + corners!).toBe(space[14] + size.touch);
  });

  it("walks in from the street, back from Apple or Google", () => {
    vi.useFakeTimers();
    leaveForProvider();
    render(
      <Stage step="name" label="Name" view={ROOM}>
        <p>Words</p>
      </Stage>,
    );
    expect(house.view?.place).toBe("street");
    act(() => void vi.advanceTimersByTime(timing.streetDrawn));
    expect(house.view?.place).toBe("room");
  });

  it("puts the words away and opens the door on the way into the app", () => {
    render(
      <AwayProvider value="through">
        <Stage step="ways" label="Sign in" view={FRAPP_HOUSE}>
          <p>Words</p>
        </Stage>
      </AwayProvider>,
    );
    expect(away()).toBe(true);
    expect(house.view?.place).toBe("through");
  });

  it("holds the second half of a double press, meant for the step before", () => {
    vi.useFakeTimers();
    const press = vi.fn();
    const step = (name: string) => (
      <Stage step={name} label={name} view={FRAPP_HOUSE}>
        <button onClick={press}>{name}</button>
      </Stage>
    );
    const { rerender } = render(step("one"));
    act(() => void vi.advanceTimersByTime(timing.stepTakesTaps));
    rerender(step("two"));
    fireEvent.click(screen.getByText("two"), { detail: 2 });
    expect(press).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(timing.stepTakesTaps));
    fireEvent.click(screen.getByText("two"), { detail: 2 });
    expect(press).toHaveBeenCalledOnce();
  });
});

/** Its row says how long somebody looked at a house with nothing said yet. */
describe("a step as a screen", () => {
  function At({ screen: name }: { screen: string }) {
    useContentReady(name, `/${name}`);
    return null;
  }
  const page = (
    name: string,
    words: string | null,
    { away: put = "no", view = FRAPP_HOUSE as HouseView } = {} as {
      away?: Away;
      view?: HouseView;
    },
  ) => (
    <AwayProvider value={put}>
      <At screen={name} />
      <Stage step={words ?? "reading"} label="Step" view={view}>
        {words ? <p>{words}</p> : null}
      </Stage>
    </AwayProvider>
  );
  const passes = (ms: number) =>
    act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => setRecorder(null));

  it("is there once its words are up: read, walked to and not put away", async () => {
    const { rows } = recordRows();
    house.arrived = false;
    const { rerender } = render(page("join", null, { view: ROOM }));
    await passes(1_000);
    rerender(page("join", "Name", { view: ROOM }));
    await passes(1_000);
    house.arrived = true;
    rerender(page("join", "Name", { view: ROOM }));
    await passes(1_000);
    // Another step of it, and its words put away as they go in.
    rerender(page("join", "Photo", { view: ROOM }));
    rerender(page("join", "Photo", { view: ROOM, away: "through" }));
    await passes(1_000);
    const [row, ...more] = await rows();
    expect(row).toMatchObject({ kind: "screen", name: "join", outcome: "ok" });
    expect(row!.ms).toBeGreaterThanOrEqual(2_000);
    expect(row!.ms).toBeLessThan(2_100);
    expect(more).toEqual([]);
  });

  it("is none that never had words: whoever is signed in is sent on from sign-in", async () => {
    const { rows } = recordRows();
    const { rerender } = render(
      page("sign-in", "Ways in", { away: "leaving" }),
    );
    await passes(500);
    rerender(page("welcome", null));
    await passes(500);
    rerender(page("join", "Find your chapter"));
    await passes(100);
    expect(await rows()).toMatchObject([
      { name: "join", outcome: "ok", facts: { start: "cold" } },
    ]);
  });
});

describe("a phone's keyboard in its browser", () => {
  const step = (
    <Stage step="name" label="Name" view={ROOM}>
      <Says title="What do people call your chapter?" />
      <input aria-label="Name" />
      <TermsLine />
    </Stage>
  );
  const hidden = (text: RegExp | string) =>
    screen.getByText(text).closest('[class*="fr:hidden"]') !== null;

  it("leaves the step standing on it, with the house looked at up close", () => {
    render(step);
    expect(house.view?.look).toBeNull();
    windowIs(390, 800, 336);
    expect(screen.getByRole("main").style.height).toBe("464px");
    expect(house.view?.look).toBe("name");
    // What isn't needed to type steps away, and is back after it. The Terms
    // stay: the button they stand by can still be pressed.
    expect(hidden(/What do people call/)).toBe(true);
    expect(hidden(START_WORDS.terms.terms)).toBe(false);
    windowIs(390, 800);
    expect(hidden(/What do people call/)).toBe(false);
  });

  it("brings the dark the words are read on with them, and beside the house there is none", () => {
    const watching: ResizeObserverCallback[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          watching.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    render(step);
    act(() => watching.forEach((told) => told([], {} as ResizeObserver)));
    const shade = () => screen.queryByTestId("start-shade");
    const first = shade()!;
    expect(first.style.transitionDelay).toBe(`${timing.startShadeHolds}ms`);
    expect(first.style.height).toBe(`${startShade.over}px`);
    // Another one for each move, so it is all there again at once.
    windowIs(390, 800, 336);
    expect(shade()).not.toBe(first);
    windowIs(1280, 800);
    expect(shade()).toBeNull();
  });

  it("follows the page where the browser slid it", () => {
    render(step);
    windowIs(390, 800, 336);
    VIEWPORT.offsetTop = 120;
    act(() => void VIEWPORT.dispatchEvent(new Event("scroll")));
    expect(screen.getByRole("main").style.top).toBe("120px");
    VIEWPORT.offsetTop = 0;
  });

  it("is not a page pinched in to be read", () => {
    render(step);
    VIEWPORT.scale = 2;
    windowIs(390, 800, 400);
    expect(screen.getByRole("main").style.height).toBe("800px");
    VIEWPORT.scale = 1;
  });
});

describe("the browser's Back", () => {
  it("goes back a step for as long as there is one", async () => {
    const back = vi.fn();
    const step = (name: string, to: (() => void) | null) => (
      <Stage step={name} label={name} view={FRAPP_HOUSE} back={to}>
        Words
      </Stage>
    );
    const { rerender } = render(step("three", back));
    const goBack = async () => {
      act(() => window.history.back());
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    };
    await goBack();
    expect(back).toHaveBeenCalledTimes(1);
    rerender(step("two", back));
    await goBack();
    expect(back).toHaveBeenCalledTimes(2);
  });

  it("does nothing where there is no going back, however often", async () => {
    const { rerender } = render(
      <Stage step="making" label="making" view={FRAPP_HOUSE} browserBack="stay">
        Words
      </Stage>,
    );
    const page = window.history.length;
    for (let presses = 0; presses < 2; presses += 1) {
      act(() => window.history.back());
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
      expect(window.history.length).toBe(page);
      expect(window.history.state).toMatchObject({ frappStep: true });
    }
    // Then a step that has one, by the browser's Back alone.
    const back = vi.fn();
    rerender(
      <Stage step="made" label="made" view={FRAPP_HOUSE} browserBack={back}>
        Words
      </Stage>,
    );
    expect(screen.queryByRole("button")).toBeNull();
    act(() => window.history.back());
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(back).toHaveBeenCalledOnce();
  });
});

describe("what a field found", () => {
  const card = () => {
    render(
      <Stage step="school" label="School" view={ROOM}>
        <WithResults results={<p>Cypher College</p>}>
          <input aria-label="School" />
        </WithResults>
      </Stage>,
    );
    return screen.getByText("Cypher College").parentElement!;
  };

  it("lies over the house on a phone turned sideways, with room for two rows over its keyboard", () => {
    windowIs(844, 390, 255);
    const { style, className } = card();
    expect(className).toContain("fr:fixed");
    expect(parseInt(style.left)).toBeGreaterThan(space[14] + size.startColumn);
    expect(parseInt(style.maxHeight)).toBeGreaterThanOrEqual(2 * size.row);
  });

  it("lies under the field on a computer", () => {
    windowIs(1280, 800);
    expect(card().className).toContain("fr:top-full");
  });
});

describe("fields that follow each other", () => {
  it("keeps the last one until the next has the keyboard", () => {
    vi.useFakeTimers();
    const relay = (at: string) => (
      <FieldRelay at={at}>{(one) => <input aria-label={one} />}</FieldRelay>
    );
    const { rerender } = render(relay("email"));
    rerender(relay("code"));
    expect(screen.getByLabelText("email")).toBeInTheDocument();
    expect(screen.getByLabelText("code")).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(timing.fieldRelay));
    expect(screen.queryByLabelText("email")).toBeNull();
  });
});
