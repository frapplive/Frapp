import type { HouseCommand, HouseEvent } from "@repo/house-scene/view";
import { act } from "react";
import { vi } from "vitest";
import { NARROW } from "../../building/measured";

/** A house that draws nothing: it keeps what it is told, and says what a spec has it say. */
export class StubbedHouse {
  static all: StubbedHouse[] = [];
  static broken = false;
  told: HouseCommand[] = [];
  looks: number[] = [];
  /** Where the pole it shares is now, and how often the page has asked. */
  poleAt = { x: 300, unit: 2 };
  asked = 0;
  over = false;
  constructor(
    public canvas: HTMLCanvasElement,
    private tell: (event: HouseEvent) => void,
    public options: { family: string; reduced?: boolean },
  ) {
    if (StubbedHouse.broken) throw new Error("No canvas");
    StubbedHouse.all.push(this);
  }
  send(command: HouseCommand) {
    this.told.push(command);
  }
  glance(look: number) {
    this.looks.push(look);
  }
  pole() {
    this.asked++;
    return this.poleAt;
  }
  stop() {
    this.over = true;
  }
  /** The last command it was told of one type. */
  last<T extends HouseCommand["type"]>(type: T) {
    return this.told
      .filter(
        (command): command is Extract<HouseCommand, { type: T }> =>
          command.type === type,
      )
      .at(-1);
  }
  says(event: HouseEvent) {
    return act(async () => this.tell(event));
  }
}

type Watcher = { tell: IntersectionObserverCallback; ahead: boolean };
const watching = new Map<Element, Set<Watcher>>();
const resizing = new Map<Element, Set<() => void>>();
const motion = Object.assign(new EventTarget(), { matches: false });

/** A browser with nothing on screen yet: a phone's, or one with a wide window. */
export function stubBrowser({ reduced = false, phone = false } = {}) {
  StubbedHouse.all = [];
  StubbedHouse.broken = false;
  watching.clear();
  resizing.clear();
  motion.matches = reduced;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) =>
    query === NARROW ? { matches: phone } : motion,
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private told: () => void) {}
      observe(el: Element) {
        resizing.set(el, (resizing.get(el) ?? new Set()).add(this.told));
      }
      disconnect() {
        resizing.forEach((told) => told.delete(this.told));
      }
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      private self: Watcher;
      constructor(
        tell: IntersectionObserverCallback,
        { rootMargin }: IntersectionObserverInit = {},
      ) {
        this.self = { tell, ahead: rootMargin !== undefined };
      }
      observe(el: Element) {
        watching.set(el, (watching.get(el) ?? new Set()).add(this.self));
      }
      disconnect() {
        watching.forEach((watchers) => watchers.delete(this.self));
      }
    },
  );
}

/** Scrolls the page to where `el` is on screen, a screen away ("near"), or further off. */
export const scrollTo = (el: Element, where: "on screen" | "near" | "far") =>
  act(async () => {
    const tell = (ahead: boolean, isIntersecting: boolean) => {
      const height = isIntersecting ? 400 : 0;
      const entry = {
        target: el,
        isIntersecting,
        intersectionRatio: isIntersecting ? 1 : 0,
        intersectionRect: { height },
        boundingClientRect: { height: 400 },
        rootBounds: { height: 800 },
      } as unknown as IntersectionObserverEntry;
      for (const watcher of [...(watching.get(el) ?? [])])
        if (watcher.ahead === ahead)
          watcher.tell([entry], {} as IntersectionObserver);
    };
    tell(true, where !== "far");
    await vi.dynamicImportSettled();
    tell(false, where === "on screen");
  });

/** How much of the page is still being watched, for its size or for coming on screen. */
export const watched = () =>
  [...watching.values(), ...resizing.values()].reduce(
    (all, { size }) => all + size,
    0,
  );

/** Something on the page has changed size. */
export const resize = (el: Element) =>
  act(async () => resizing.get(el)?.forEach((told) => told()));

export const reduceMotion = (on: boolean) =>
  act(async () => {
    motion.matches = on;
    motion.dispatchEvent(new Event("change"));
  });
