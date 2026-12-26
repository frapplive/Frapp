// @vitest-environment jsdom
import { act } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindPostHogAdapterForTests,
  createMemoryPostHogAdapter,
} from "../../lib/posthog/client";
import { scrollTo, stubBrowser, StubbedHouse } from "./__mocks__/house";
import { YourRoom } from "./your-room";

vi.mock("@repo/house-scene", () => ({ HouseScene: StubbedHouse }));

const START_URL = "https://app.example/found";
const ROOM = <YourRoom startUrl={START_URL} />;

let root: Root;
const page = () => document.getElementById("page")!;
const field = () => page().querySelector("input")!;
const share = () =>
  [...page().querySelectorAll("button")].find((button) =>
    button.textContent!.startsWith("Share"),
  )!;
const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
/** What the drawing was last told to show. */
const shown = () => {
  const { name, light, things, people } =
    StubbedHouse.all[0]!.last("view")!.view;
  return {
    name,
    light,
    things: things?.length,
    people: people?.length,
  };
};
const type = (text: string) =>
  act(async () => {
    const { set } = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!;
    set!.call(field(), text);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });

/** Where the room's wall is seen, and the card under it. */
const wall = () =>
  page().querySelector("h2")!.parentElement!.nextElementSibling as HTMLElement;
const card = () => wall().nextElementSibling as HTMLElement;
const canvas = () => page().querySelector("canvas")!;

/** The visitor has scrolled to the room, and its first picture is up. */
async function arrive() {
  await scrollTo(canvas(), "on screen");
  await StubbedHouse.all[0]!.says({ type: "drawn" });
  await scrollTo(wall(), "on screen");
}

/** What can be seen of the page: all of the window, until a keyboard comes up. */
const screen = Object.assign(new EventTarget(), { offsetTop: 0, height: 0 });
/** The window, or what a keyboard leaves of it, is another size now. */
async function change(size: { width?: number; height?: number }) {
  if (size.width !== undefined)
    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(
      size.width,
    );
  screen.height = size.height ?? screen.height;
  screen.dispatchEvent(new Event("resize"));
  await wait(300);
}

beforeEach(async () => {
  vi.useFakeTimers();
  bindPostHogAdapterForTests(createMemoryPostHogAdapter().adapter);
  stubBrowser();
  screen.height = window.innerHeight;
  vi.stubGlobal("visualViewport", screen);
  vi.stubGlobal("scrollBy", vi.fn());
  document.body.innerHTML = "<div id='page'></div>";
  root = createRoot(page());
  await act(async () => root.render(ROOM));
});
afterEach(async () => {
  await act(async () => root.unmount());
  bindPostHogAdapterForTests(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the room a new chapter gets", () => {
  it.each([
    { on: "a laptop", phone: false, top: 234, bottom: 214 },
    { on: "a phone", phone: true, top: 230, bottom: 208 },
  ])(
    "is seen from far back, between the words and the card, on $on",
    async ({ phone, top, bottom }) => {
      stubBrowser({ phone });
      await act(async () => root.unmount());
      root = createRoot(page());
      await act(async () => root.render(ROOM));
      vi.spyOn(canvas(), "clientHeight", "get").mockReturnValue(900);
      vi.spyOn(wall(), "offsetTop", "get").mockReturnValue(200);
      vi.spyOn(wall(), "offsetHeight", "get").mockReturnValue(500);
      await scrollTo(canvas(), "near");
      const [room] = StubbedHouse.all;
      expect(room!.last("setting")!.setting).toEqual({ far: true });
      expect(room!.last("frame")!.frame).toEqual({
        top,
        right: 0,
        bottom,
        left: 0,
      });
    },
  );

  it("fills up once it is seen", async () => {
    await scrollTo(canvas(), "near");
    await StubbedHouse.all[0]!.says({ type: "drawn" });
    await wait(9000);
    const empty = { name: "Your chapter", light: 0.3, things: 0, people: 0 };
    expect(shown()).toEqual(empty);

    await arrive();
    await wait(499);
    expect(shown()).toEqual(empty);
    await wait(1);
    expect(shown()).toEqual({ ...empty, light: 0.7 });
    await wait(1800);
    expect(shown()).toEqual({ ...empty, light: 1, things: 5, people: 1 });
    await wait(3000);
    expect(shown()).toEqual({ ...empty, light: 1, things: 5, people: 10 });
  });

  it("waits with that for its first picture", async () => {
    await scrollTo(canvas(), "on screen");
    await scrollTo(wall(), "on screen");
    await wait(9000);
    expect(shown()).toMatchObject({ light: 0.3, things: 0, people: 0 });
    await StubbedHouse.all[0]!.says({ type: "drawn" });
    await wait(500);
    expect(shown()).toMatchObject({ light: 0.7 });
  });

  it("puts the name on the wall as it is typed, and the filling up leaves it there", async () => {
    await type("Maple");
    await arrive();
    expect(shown()).toMatchObject({ name: "Maple", things: 0 });
    await wait(1100);
    await type("Maple Street");
    expect(shown()).toMatchObject({ name: "Maple Street", things: 2 });
    await wait(9000);
    expect(shown()).toEqual({
      name: "Maple Street",
      light: 1,
      things: 5,
      people: 10,
    });
    await type("  ");
    expect(shown()).toMatchObject({ name: "Your chapter", people: 10 });
  });

  it("ends a name the wall has no room for after a whole word, on the wall only", async () => {
    await arrive();
    const fits =
      "The Chapter With The Longest Name That Goes Up On A Wall In Town";
    expect(fits).toHaveLength(64);
    await type(fits);
    expect(shown().name).toBe(fits);
    await type(`${fits}ship`);
    expect(shown().name).toBe(fits.slice(0, -" Town".length));
    await type(`${fits} And Beyond`);
    expect(shown().name).toBe(fits);
    expect(field().value).toBe(`${fits} And Beyond`);
  });

  it("leaves the nav where it is, for the page isn't over", () => {
    expect(page().querySelector("[data-nav-end]")).toBeNull();
  });

  it("opens the app with the name", async () => {
    await type("Maple Street");
    const form = page().querySelector("form")!;
    expect(form.method).toBe("get");
    expect(form.action).toBe(START_URL);
    expect([...new FormData(form)]).toEqual([["chapter", "Maple Street"]]);
    expect(form.querySelector("button")!.type).toBe("submit");
  });

  it("keeps a name typed before the page was ready", async () => {
    await act(async () => root.unmount());
    page().innerHTML = renderToString(ROOM);
    field().value = "Maple Street";
    await act(async () => {
      root = hydrateRoot(page(), ROOM);
    });
    await arrive();
    expect(field().value).toBe("Maple Street");
    expect(shown()).toMatchObject({ name: "Maple Street" });
  });

  describe("while the name is typed", () => {
    const away = () => share().closest("[data-away]") !== null;
    const lift = () => card().style.translate;
    const scrolled = () =>
      vi
        .mocked(window.scrollBy)
        .mock.calls.map(([to]) => (to as ScrollToOptions).top);

    beforeEach(async () => {
      wall().getBoundingClientRect = () => new DOMRect(0, 60, 390, 366);
      stubBrowser({ phone: true });
      field().focus();
      await wait(300);
    });

    it("brings the card up under the wall, over where Share was, and puts them back after", async () => {
      expect(lift()).toBe("0px -188px");
      expect(away()).toBe(true);

      // A press that takes the field's focus is over before anything moves.
      window.dispatchEvent(new Event("pointerdown"));
      field().blur();
      await wait(2000);
      expect(lift()).toBe("0px -188px");
      window.dispatchEvent(new Event("pointerup"));
      await wait(300);
      expect(lift()).toBe("0px");
      expect(away()).toBe(false);
    });

    it("lets the keyboard go on to Share, and has it in sight once the card is down", async () => {
      expect(share().closest("[inert]")).toBeNull();
      share().getBoundingClientRect = () => new DOMRect(0, 346, 200, 54);
      vi.mocked(window.scrollBy).mockClear();
      share().focus();
      await wait(300);
      expect(document.activeElement).toBe(share());
      expect(away()).toBe(false);
      // From 400 it goes 426 down with the card, in a window of 768.
      expect(scrolled()).toEqual([70]);
    });

    it("does so too when the keyboard gets there on the card's way down", async () => {
      page().querySelector<HTMLElement>("form button")!.focus();
      await wait(300);
      vi.mocked(window.scrollBy).mockClear();
      share().getBoundingClientRect = () => new DOMRect(0, 346, 200, 54);
      share().focus();
      await wait(300);
      expect(scrolled()).toEqual([]);
      card().dispatchEvent(new Event("transitionend", { bubbles: true }));
      expect(scrolled()).toEqual([70]);
    });

    it("finds the card its place again when the keyboard comes up, but not when only the browser's bars go", async () => {
      vi.mocked(window.scrollBy).mockClear();
      await change({ height: window.innerHeight - 100 });
      expect(scrolled()).toEqual([]);
      await change({ height: 160 });
      expect(lift()).toBe("0px -202px");
      expect(scrolled()).toEqual([76]);
    });

    it("does so when the window gets wider or narrower", async () => {
      stubBrowser();
      await change({ width: 1200 });
      expect(lift()).toBe("0px");
      expect(away()).toBe(false);
      stubBrowser({ phone: true });
      await change({ width: 390 });
      expect(lift()).toBe("0px -188px");
    });
  });
});
