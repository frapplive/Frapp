import { color, size, space } from "@repo/theme/phone";
import { Pressable } from "react-native";
import { act } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { buttonLook } from "../button/button.look";
import type { Live } from "../look/look";
import { rulesOf } from "../look/look";
import { segmentsLook } from "./segments.look";
import { segmentPicks } from "./segments.model";
import { Choice as PhoneChoice } from "./segments.phone";
import { segmentsStates } from "./segments.states";
import { Choice as WebChoice, Tabs, ViewSwitch } from "./segments.web";

const { ticked } = vi.hoisted(() => ({ ticked: vi.fn() }));
vi.mock("../haptics/haptics.phone", () => ({ selectionHaptic: ticked }));

// Which is held is Radix's to say to a screen reader; how it looks is ours.
vi.mock("@radix-ui/react-tabs", () => ({
  Root: "div",
  List: "div",
  Trigger: "button",
  Content: "div",
}));

const picks = vi.fn();
beforeEach(() => void vi.clearAllMocks());

type Shown = Pick<(typeof segmentsStates)[string], "options" | "value"> & {
  clearable?: boolean;
};
const web = ({ options, value, clearable }: Shown) =>
  draw(WebChoice<"here" | "late" | "excused">, {
    options,
    value,
    clearable,
    label: "Ben Carver",
    onChange: picks,
  });
const phone = ({ options, value, clearable }: Shown) =>
  draw(PhoneChoice<"here" | "late" | "excused">, {
    options,
    value,
    clearable,
    size: "small",
    label: "Ben Carver",
    onChange: picks,
  });
const ofState = ({ options, value }: Shown): Shown => ({ options, value });

/** A count on the phone names its color, which web's takes from its segment. */
const bare = (parts: ReturnType<typeof drawnAlike>["onWeb"]) =>
  parts.map(([part, style]) => {
    const { color: ink, ...rest } = style as Record<string, unknown>;
    return [part, part === "count" && ink !== color.warn ? rest : style];
  });

describe.each(Object.entries(segmentsStates))("%s", (_, state) => {
  const said = ofState(state);

  it("draws its parts, its words and what is heard, on both", () => {
    const onWeb = web(said);
    const onPhone = phone(said);
    expect(partsOnWeb(segmentsLook, onWeb)).toEqual(state.draws);
    expect(partsOnPhone(segmentsLook, onPhone)).toEqual(state.draws);
    expect(words(onWeb)).toEqual(words(onPhone));
    expect(
      onWeb.findAllByType("button").map(({ props }) => props["aria-label"]),
    ).toEqual(state.says);
    expect(
      onPhone
        .findAllByType(Pressable)
        .map(({ props }) => props.accessibilityLabel),
    ).toEqual(state.says);
  });

  it("is the same as a page's views and as tabs, on web", () => {
    const { options, value } = said;
    const shared = { value, label: "Ben Carver", onChange: picks };
    // The step a page's views and its tabs always are.
    const choice = draw(WebChoice<string>, {
      ...shared,
      options,
      size: "base",
    });
    const drawnAs = (drawn: ReturnType<typeof draw>) =>
      drawn
        .findAll(
          ({ type, props }) =>
            typeof type === "string" &&
            /\bui-segments-(?!track)/.test(String(props.className)),
        )
        .map(({ props }) => String(props.className).match(/ui-\S+/g));
    const views = draw(ViewSwitch<string>, { ...shared, views: options });
    expect(drawnAs(views)).toEqual(drawnAs(choice));
    expect(words(views)).toEqual(words(choice));
    if (value === null) return;
    const tabs = draw(Tabs<string>, {
      ...shared,
      value,
      tabs: options.map((option) => ({ ...option, content: null })),
    });
    expect(drawnAs(tabs)).toEqual(drawnAs(choice));
    expect(words(tabs)).toEqual(words(choice));
  });

  it("is in one look on both, at rest and pressed", () => {
    for (const live of [undefined, "press"] as (Live | undefined)[]) {
      const { onWeb, onPhone } = drawnAlike(
        segmentsLook,
        web(said),
        phone(said),
        live,
      );
      expect(bare(onWeb)).toEqual(bare(onPhone));
    }
  });
});

it("tints the answer that is held by what holding it means, never by the chapter", () => {
  const held = (value: "here" | "late" | "excused") => {
    const { options } = segmentsStates["a plain answer"]!;
    const { onWeb } = drawnAlike(
      segmentsLook,
      web({ options, value }),
      phone({ options, value }),
    );
    return onWeb
      .filter(([part]) => part === "segment")
      .map(([, style]) => (style as Record<string, unknown>).backgroundColor)
      .filter(Boolean);
  };
  expect(held("here")).toEqual([color.okWash]);
  expect(held("late")).toEqual([color.warnWash]);
  expect(held("excused")).toEqual([color.fillThumb]);
});

it("answers a pointer and a press, but for the one held and one that is off", () => {
  const option = { value: "here", label: "Here" };
  const at = { held: false, size: "small" } as const;
  expect(segmentPicks(option, at).live).toEqual({
    hover: "rest",
    press: "rest",
  });
  expect(segmentPicks(option, { ...at, held: true }).live).toEqual({});
  expect(segmentPicks({ ...option, disabled: true }, at).live).toEqual({});
});

it("is as tall as the button of its size, and a touch answers across 44", () => {
  for (const at of ["small", "large"] as const) {
    const heightOf = (look: typeof segmentsLook | typeof buttonLook) =>
      rulesOf(look, look === buttonLook ? "frame" : "track").find(
        ({ of }) => of?.variant === "size" && of.option === at,
      )?.style.height;
    expect(heightOf(segmentsLook)).toBe(heightOf(buttonLook));
    const drawn = draw(PhoneChoice<"here">, {
      options: [{ value: "here", label: "Here" }],
      value: null,
      label: "Attendance",
      size: at,
      onChange: picks,
    });
    const { height } = styleOnPhone(segmentsLook, drawn, "track");
    const { top, bottom } = drawn.findByType(Pressable).props.hitSlop;
    expect(
      Number(height) - 2 * space[0.5] + top + bottom,
    ).toBeGreaterThanOrEqual(size.touch);
  }
});

describe("a press on the answer that is held", () => {
  const { options } = segmentsStates["a plain answer"]!;
  const press = (clearable: boolean) => {
    const said = { options, value: "here", clearable } as const;
    const onWeb = web(said).findAllByType("button")[0]!;
    const onPhone = phone(said).findAllByType(Pressable)[0]!;
    act(() => onWeb.props.onClick());
    act(() => onPhone.props.onPress());
  };

  it("does nothing", () => {
    press(false);
    expect(picks).not.toHaveBeenCalled();
    expect(ticked).not.toHaveBeenCalled();
  });

  it("is passed on where it can be taken back", () => {
    press(true);
    expect(picks.mock.calls).toEqual([["here"], ["here"]]);
    expect(ticked).toHaveBeenCalledOnce();
  });
});

// jsdom lays nothing out: that no word of four answers is cut at a phone's
// width is the browser's to show.
it("goes on to a second line only where it is told to, each answer as tall as a finger needs", () => {
  const { options, value } = segmentsStates["a plain answer"]!;
  const classesOf = (wraps?: boolean) => {
    const drawn = draw(WebChoice<"here" | "late" | "excused">, {
      options,
      value,
      wraps,
      label: "Each sends",
      onChange: picks,
    });
    const split = (node: { props: Record<string, unknown> }) =>
      String(node.props.className).split(" ");
    return {
      track: split(
        drawn.find(({ type, props }) =>
          Boolean(type === "div" && props.role === "radiogroup"),
        ),
      ),
      segment: split(drawn.findAllByType("button")[0]!),
    };
  };
  const reach = "fr:pointer-coarse:before:size-touch";
  expect(classesOf().track).not.toContain("fr:flex-wrap");
  expect(classesOf().segment).toContain(reach);
  const wrapped = classesOf(true);
  expect(wrapped.track).toContain("fr:flex-wrap");
  // A finger's height of its own, as a reach would take the next line's press.
  expect(wrapped.segment).toContain("fr:pointer-coarse:min-h-touch");
  expect(wrapped.segment).not.toContain(reach);
});
