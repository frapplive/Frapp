import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FRAPP_HOUSE,
  type HouseCommand,
  type HouseEvent,
  type HouseView,
} from "@repo/house-scene/view";

const report = vi.hoisted(() => ({
  reportHouseFailure: vi.fn(),
  reportHousePace: vi.fn(),
}));
vi.mock("./house-report", () => report);

const scene = vi.hoisted(() => ({
  all: [] as FakeScene[],
  broken: false,
}));
type FakeScene = {
  told: HouseCommand[];
  over: boolean;
  tell: (event: HouseEvent) => void;
};
vi.mock("@repo/house-scene", () => ({
  HouseScene: class implements FakeScene {
    told: HouseCommand[] = [];
    over = false;
    constructor(
      _: HTMLCanvasElement,
      public tell: (event: HouseEvent) => void,
    ) {
      if (scene.broken) throw new Error("No canvas");
      scene.all.push(this);
    }
    send(command: HouseCommand) {
      this.told.push(command);
    }
    glance() {}
    stop() {
      this.over = true;
    }
  },
}));

import { motion, timing } from "@repo/theme/tokens";
import { Skeleton } from "@repo/ui/web/skeleton";
import { HouseProvider, useHouse, useHouseOverApp } from "./house";

const FREE = { top: 40, right: 0, bottom: 40, left: 440 };
const ROOM: HouseView = { ...FRAPP_HOUSE, place: "room" };

function Page({ view = FRAPP_HOUSE }: { view?: HouseView | null }) {
  const { arrived } = useHouse(view, FREE);
  return arrived ? <p>Words</p> : null;
}

function Loading() {
  return <Skeleton label="Loading the chat">{null}</Skeleton>;
}

function App() {
  return <p>{useHouseOverApp() ? "Under the house" : "In the clear"}</p>;
}

const settled = ({ place, room, letters }: HouseView): HouseEvent => ({
  type: "settled",
  place,
  room,
  letters,
});
const canvas = () => document.querySelector("canvas");
const tell = (...events: HouseEvent[]) =>
  act(() => events.forEach((event) => scene.all.at(-1)!.tell(event)));
const show = async (page: React.ReactNode) => {
  const { rerender } = render(<HouseProvider>{page}</HouseProvider>);
  await act(() => vi.dynamicImportSettled());
  return (next: React.ReactNode) =>
    rerender(<HouseProvider>{next}</HouseProvider>);
};

describe("the house behind the pages before the app", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    scene.all = [];
    scene.broken = false;
  });
  afterEach(cleanup);

  it("draws nothing for a page that doesn't stand on it", async () => {
    await show(<p>Plain</p>);
    expect(canvas()).toBeNull();
    expect(scene.all).toHaveLength(0);
  });

  it("tells a drawing that has just loaded what to show, the free part first", async () => {
    await show(<Page />);
    const { told } = scene.all[0]!;
    expect(told.map(({ type }) => type)).toEqual([
      "motion",
      "pause",
      "frame",
      "view",
    ]);
    expect(told.at(-1)).toEqual({ type: "view", view: FRAPP_HOUSE });
    // The words never wait for the drawing to load.
    expect(screen.getByText("Words")).toBeTruthy();
  });

  it("keeps one drawing from page to page, and the words away on the walk in", async () => {
    const go = await show(<Page key="sign-in" />);
    tell(settled(FRAPP_HOUSE), { type: "drawn" });
    go(<Page key="found" view={ROOM} />);
    expect(screen.queryByText("Words")).toBeNull();
    tell(settled(ROOM));
    expect(screen.getByText("Words")).toBeTruthy();
    expect(scene.all).toHaveLength(1);
  });

  it("doesn't put up a house until a page knows whose it is", async () => {
    const go = await show(<Page view={null} />);
    const views = () =>
      scene.all[0]!.told.filter(({ type }) => type === "view");
    expect(views()).toEqual([]);
    go(<Page view={ROOM} />);
    expect(views()).toEqual([{ type: "view", view: ROOM }]);
    expect(scene.all).toHaveLength(1);
  });

  describe("left for the app", () => {
    const over = () => canvas()!.className.includes("fr:z-house");
    const shown = () => canvas()!.className.includes("fr:opacity-shown");
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    async function leave(app: React.ReactNode, drawn = true) {
      const go = await show(<Page />);
      if (drawn) tell(settled(FRAPP_HOUSE), { type: "drawn" });
      vi.useFakeTimers();
      go(app);
      return go;
    }
    afterEach(() => vi.useRealTimers());

    it("stays over it until nothing in it is loading, then goes", async () => {
      const go = await leave(<Loading />);
      await wait(timing.houseLifts * 5);
      expect([over(), shown()]).toEqual([true, true]);
      go(<p>Chat</p>);
      await wait(timing.houseLifts);
      expect([over(), shown()]).toEqual([true, false]);
      await wait(motion.context.duration);
      expect(canvas()).toBeNull();
      expect(scene.all[0]!.over).toBe(true);
    });

    it("tells the app when it is off it", async () => {
      await leave(<App />);
      await wait(timing.houseLifts);
      expect(screen.getByText("Under the house")).toBeTruthy();
      await wait(motion.context.duration);
      expect(screen.getByText("In the clear")).toBeTruthy();
    });

    it("never stays longer than it may", async () => {
      await leave(<Loading />);
      await wait(timing.houseStays + timing.houseLifts);
      expect(shown()).toBe(false);
      await wait(motion.context.duration);
      expect(canvas()).toBeNull();
    });

    it("goes at once when nobody had seen it", async () => {
      await leave(<Loading />, false);
      await wait(0);
      expect(canvas()).toBeNull();
    });

    it("is stood on again by a page that comes back first", async () => {
      const go = await leave(<Loading />);
      await wait(timing.houseLifts);
      go(<Page view={ROOM} />);
      await wait(timing.houseStays * 2);
      expect([over(), shown()]).toEqual([false, true]);
      expect(scene.all).toHaveLength(1);
    });
  });

  it.each([
    ["can't start", () => (scene.broken = true), () => {}],
    ["breaks", () => {}, () => tell({ type: "failed", message: "No canvas" })],
  ])(
    "leaves the words on plain ground when it %s",
    async (_, before, after) => {
      before();
      const go = await show(<Page />);
      after();
      expect(canvas()).toBeNull();
      expect(report.reportHouseFailure).toHaveBeenCalledOnce();
      go(<Page view={ROOM} />);
      expect(screen.getByText("Words")).toBeTruthy();
    },
  );

  it("reports how it ran", async () => {
    await show(<Page />);
    const pace: HouseEvent = {
      type: "pace",
      place: "street",
      frames: 200,
      slow: 2,
      worst: 40,
      density: 2,
    };
    tell(pace);
    expect(report.reportHousePace).toHaveBeenCalledWith(pace);
  });
});
