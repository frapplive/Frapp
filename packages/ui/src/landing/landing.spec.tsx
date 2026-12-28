import type { ComposerCard } from "@repo/chat-core/composer-card";
import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { withTiming } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { type Ui, UiContext, useUi } from "../around/around.phone";
import { selectionHaptic } from "../haptics/haptics.phone";
import { landingLook } from "./landing.look";
import {
  LandingRing as PhoneRing,
  useLanding as usePhoneLanding,
} from "./landing.phone";
import {
  LandingRing as WebRing,
  useLanding as useWebLanding,
} from "./landing.web";

vi.mock("../haptics/haptics.phone", () => ({ selectionHaptic: vi.fn() }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  vi.mocked(selectionHaptic).mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const poll = (): ComposerCard => ({
  kind: "poll",
  made: true,
  recordId: null,
  face: { type: "Poll", title: "Which weekend?", meta: "" },
  send: { via: "shareTask", taskId: "t1" },
});

it.each(["card", "tile"] as const)("rings a %s alike on both", (around) => {
  const { onWeb, onPhone } = drawnAlike(
    landingLook,
    draw(WebRing, { ringRef: { current: null }, around }),
    draw(PhoneRing, { glow: {} as never, around }),
  );
  expect(onWeb).toHaveLength(1);
  // How far outside the edge it stands is each drawing's own.
  expect(onWeb).toEqual(onPhone);
});

it("ticks and hands on the focus once for a card, and again for an update", () => {
  const onLand = vi.fn();
  function Lands({ card, popKey }: { card: ComposerCard; popKey: string }) {
    usePhoneLanding({ card, popKey, onLand });
    return null;
  }
  const first = poll();
  let drawn: ReactTestRenderer;
  const show = (card: ComposerCard, popKey: string) => {
    const element = createElement(Lands, { card, popKey });
    act(() => {
      if (drawn) drawn.update(element);
      else drawn = create(element);
    });
  };
  show(first, "1");
  show(first, "1");
  expect(onLand).toHaveBeenCalledTimes(1);
  show(poll(), "2");
  expect(onLand).toHaveBeenCalledTimes(2);
  expect(selectionHaptic).toHaveBeenCalledTimes(2);
});

describe("with less motion asked for", () => {
  it("only fades in on web", () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const pop = vi.fn<(frames: Keyframe[]) => { cancel: () => void }>(() => ({
      cancel: vi.fn(),
    }));
    const glow = vi.fn();
    function Lands({ card }: { card: ComposerCard }) {
      const { body, ring } = useWebLanding({ card, popKey: "1" });
      return createElement(
        "div",
        { ref: body },
        createElement(WebRing, { ringRef: ring, around: "card" }),
      );
    }
    act(() => {
      create(createElement(Lands, { card: poll() }), {
        createNodeMock: ({ type }) => ({
          animate: type === "div" ? pop : glow,
        }),
      });
    });
    expect(pop.mock.calls.map(([frames]) => frames)).toEqual([
      [{ opacity: 0 }, { opacity: 1 }],
    ]);
    expect(glow).not.toHaveBeenCalled();
  });

  it("neither grows nor rings on the phone", () => {
    const steps = vi.mocked(withTiming);
    let outside!: Ui;
    draw(function Around() {
      outside = useUi();
      return null;
    }, {});
    const lands = (reduceMotion: boolean) => {
      steps.mockClear();
      function Lands() {
        usePhoneLanding({ card: poll(), popKey: "1" });
        return null;
      }
      act(() => {
        create(
          createElement(
            UiContext,
            { value: { ...outside, reduceMotion } },
            createElement(Lands),
          ),
        );
      });
      return steps.mock.calls.map(([to]) => to);
    };
    expect(lands(true)).toEqual([1]);
    expect(lands(false)).toContain(0);
  });
});

it("pops a card on web only as it arrives", () => {
  const animate = vi.fn(() => ({ cancel: vi.fn() }));
  function Lands({ card }: { card: ComposerCard }) {
    const { body } = useWebLanding({ card, popKey: "1" });
    return createElement("div", { ref: body });
  }
  const card = poll();
  const show = () =>
    act(() => {
      create(createElement(Lands, { card }), {
        createNodeMock: () => ({ animate }),
      });
    });
  show();
  expect(animate).toHaveBeenCalledTimes(1);
  act(() => void vi.runAllTimers());
  show();
  expect(animate).toHaveBeenCalledTimes(1);
});
