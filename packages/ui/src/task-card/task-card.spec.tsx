import { createElement, type ComponentType, type ReactNode } from "react";
import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { paper, ticket } from "@repo/theme/paper";
import { opacity } from "@repo/theme/phone";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { boxLook } from "../box/box.look";
import { HoverWords } from "../hover-word/hover-word.web";
import { takeLook } from "../take/take.look";
import { taskCardLook } from "./task-card.look";
import * as phone from "./task-card.phone";
import {
  openedTaskStates,
  taskCardStates,
  taskStepStates,
  writtenTaskStates,
} from "./task-card.states";
import * as web from "./task-card.web";

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("../haptics/haptics.phone", () => ({
  commitHaptic: vi.fn(),
  selectionHaptic: vi.fn(),
}));
// Their menus open over the page, which there is none of here.
vi.mock("../menu/menu.web", () => ({
  ContextMenu: ({ children }: { children: ReactNode }) => children,
  MoreMenu: () => null,
}));
vi.mock("../menu/menu.phone", () => ({
  MoreMenu: () => null,
  useThingMenu: () => ({ has: false, isOpen: false, node: null }),
}));

type State = { props: object; draws: string[] };
const DRAWN = [
  ["TaskCard", taskCardStates],
  ["OpenedTask", openedTaskStates],
  ["TaskStep", taskStepStates],
  ["WrittenTask", writtenTaskStates],
] as const;
describe.each(DRAWN)("%s", (name, states) => {
  it.each(Object.entries<State>(states))(
    "%s has the same parts and words on both",
    (_, { props, draws }) => {
      const onPhone = draw(phone[name] as ComponentType<object>, props);
      const onWeb = draw(web[name] as ComponentType<object>, props);
      expect(partsOnWeb(taskCardLook, onWeb)).toEqual(draws);
      expect(partsOnPhone(taskCardLook, onPhone)).toEqual(draws);
      expect(words(onPhone).sort()).toEqual(words(onWeb).sort());
    },
  );
});

it("always says whose it is on its cream end", () => {
  for (const { props } of Object.values(taskCardStates)) {
    const card = draw(phone.TaskCard, props);
    const box = partsOnPhone(boxLook, card).length > 0;
    expect(box || words(card).includes(String(props.lead))).toBe(true);
  }
});

it("says its day is past in one ink, closed and opened", () => {
  const closed = (late: boolean) =>
    styleOnPhone(
      taskCardLook,
      draw(phone.TaskCard, { title: "Order pizza", line: "Due today", late }),
      "line",
    ).color;
  const opened = (late: boolean) =>
    styleOnPhone(
      taskCardLook,
      draw(phone.OpenedTask, { name: "Order pizza", due: "Due today", late }),
      "due",
    ).color;
  expect(closed(true)).toBe(paper.inkLate);
  expect(opened(true)).toBe(paper.inkLate);
  expect(closed(false)).toBe(paper.inkLightMuted);
  // Done is no longer late, though its day is past.
  expect(
    styleOnPhone(
      taskCardLook,
      draw(phone.TaskCard, {
        title: "Order pizza",
        line: "Due today",
        late: true,
        box: "done",
      }),
      "line",
    ).color,
  ).toBe(paper.inkLightMuted);
  expect(opened(false)).toBe(paper.inkLight);
});

it("strikes what is done, and only that", () => {
  const struck = (root: ReturnType<typeof draw>, part: "title" | "stepWords") =>
    styleOnPhone(taskCardLook, root, part).textDecorationLine;
  for (const [state, line] of [
    ["done", "line-through"],
    ["open", undefined],
  ] as const) {
    const card = draw(phone.TaskCard, { title: "Load the van", box: state });
    const step = draw(phone.TaskStep, { step: state, words: "Load the van" });
    expect(struck(card, "title")).toBe(line);
    expect(struck(step, "stepWords")).toBe(line);
  }
});

it("has a faint button when it can't be taken, and a faint box on a step that isn't theirs", () => {
  const faint = (held: boolean) => [
    styleOnPhone(
      takeLook,
      draw(phone.TaskCard, { title: "Drive", take: "Claim", held }),
      "frame",
    ).opacity,
    styleOnPhone(
      taskCardLook,
      draw(phone.TaskStep, { step: "open", held, words: "Load the van" }),
      "mark",
    ).opacity,
  ];
  expect(faint(true)).toEqual([opacity.disabled, opacity.disabled]);
  expect(faint(false)).toEqual([undefined, undefined]);
});

it("puts the press that takes a step off around its cross alone", () => {
  const props = {
    step: "open",
    words: "Load the van",
    remove: (it: ReactNode) => createElement("nav", {}, it),
  } as const;
  for (const drawn of [draw(phone.TaskStep, props), draw(web.TaskStep, props)])
    expect(words(drawn.findByType("nav" as never))).toEqual([]);
});

it("reads from one end to the other", () => {
  const { stub, near, far } = ticket.task;
  for (const [ink, papers] of [
    [paper.ink, [stub]],
    [paper.inkLight, [near, far]],
    [paper.inkLightMuted, [near, far]],
    [paper.inkLate, [near, far]],
  ] as const)
    for (const under of papers)
      expect(
        contrastRatio(parseHex(ink)!, parseHex(under)!),
        `${ink} on ${under}`,
      ).toBeGreaterThanOrEqual(AA_NORMAL);
});

describe("a card under the pointer or a finger", () => {
  const TITLE = "Set up tables";
  const act = { track: "tasks: card", title: TITLE, line: "Due Friday" };
  const box = {
    done: false,
    label: "Tick Set up tables",
    track: "task: tick",
    onPress: vi.fn(),
  };
  const onWeb = (props: object) => draw(web.PressedTask, { ...act, ...props });
  const onPhone = (props: object) =>
    draw(phone.PressedTask, { ...act, ...props });

  it("is one press that says all of it, with its box beside and not inside", () => {
    const onOpen = vi.fn();
    const card = onWeb({ onOpen, box }).findAllByType("button");
    expect(card.map(({ props }) => props["aria-label"])).toEqual([
      "Set up tables, Due Friday",
      box.label,
    ]);
    expect(card[0]!.findAllByType("button")).toHaveLength(1);
    const press = onPhone({ onOpen, box }).findAllByType(Pressable);
    expect(press.map(({ props }) => props.accessibilityLabel)).toEqual([
      "Set up tables, Due Friday",
      box.label,
    ]);
    card[0]!.props.onClick();
    press[0]!.props.onPress();
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("goes to an address on web, and says when it is the one open", () => {
    const at = onWeb({ href: "/events", current: true }).findByType("a").props;
    expect(at).toMatchObject({ href: "/events", "aria-current": true });
    expect(at.className).toContain("--ring-current");
    const page = onWeb({ onOpen: vi.fn(), current: "page" });
    expect(page.findByType("button").props["aria-current"]).toBe("page");
    expect(
      onPhone({ onOpen: vi.fn(), current: true }).findByType(Pressable).props
        .accessibilityState.selected,
    ).toBe(true);
  });

  it("is only read with nothing to open and no menu", () => {
    expect(onWeb({}).findAllByType("button")).toHaveLength(0);
    const read = onPhone({}).findByType(Pressable).props;
    expect(read.accessibilityRole).toBeUndefined();
    expect(read.accessibilityState.disabled).toBe(true);
  });

  it("greys its button while that can't be pressed", () => {
    const take = {
      word: "Claim",
      label: "Claim Set up tables",
      track: "task: claim",
      unmet: "Not your chapter",
      pending: false,
      onPress: vi.fn(),
    };
    const greyed = (
      root: ReturnType<typeof onWeb>,
      card: typeof web.TaskCard,
    ) => root.findByType(card).props.held;
    const drawn = draw(HoverWords, {
      children: createElement(web.PressedTask, { ...act, take }),
    });
    expect(greyed(drawn, web.TaskCard)).toBe(true);
    expect(greyed(onPhone({ take }), phone.TaskCard as never)).toBe(true);
  });
});
