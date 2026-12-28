import { act } from "react-test-renderer";
import { Pressable } from "react-native";
import { describe, expect, it } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  said,
} from "../../testing/parts";
import { askStepsLook } from "./ask-steps.look";
import { AskSteps as PhoneSteps } from "./ask-steps.phone";
import { askStepsStates } from "./ask-steps.states";
import { AskSteps as WebSteps } from "./ask-steps.web";

describe.each(Object.entries(askStepsStates))("%s", (_, state) => {
  it("looks alike and says the same on both", () => {
    const web = draw(WebSteps, state);
    const phone = draw(PhoneSteps, state);
    const { onWeb, onPhone } = drawnAlike(askStepsLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(said(web)).toBe(said(phone));
  });
});

it("says what it is doing, or Thinking before its first read", () => {
  const says = (state: string) => said(draw(WebSteps, askStepsStates[state]!));
  expect(says("before its first read")).toBe("Thinking");
  expect(says("reading")).toBe("Reading your tasks");
});

it("says nothing for a turn not sent yet", () => {
  const props = {
    ...askStepsStates.reading!,
    turn: { phase: "working", step: null, answer: null } as const,
  };
  expect(said(draw(() => <WebSteps {...props} />, {}))).toBe("");
  expect(
    partsOnPhone(
      askStepsLook,
      draw(() => <PhoneSteps {...props} />, {}),
    ),
  ).toEqual([]);
});

it("has nothing to press when nothing was read", () => {
  const state = askStepsStates["nothing read"]!;
  const web = draw(WebSteps, state);
  expect(said(web)).toBe("Thought for 3 seconds");
  expect(web.findAllByType("button")).toHaveLength(0);
  expect(draw(PhoneSteps, state).findAllByType(Pressable)).toHaveLength(0);
});

it("opens and folds what it read, a line for each kind", () => {
  const state = askStepsStates["two kinds read"]!;
  const web = draw(WebSteps, state);
  const phone = draw(PhoneSteps, state);
  const webLine = () => web.findByType("button").props;
  const phoneLine = () => phone.findByType(Pressable).props;
  const shown = "Thought for 12 seconds. Show what it read";
  expect(webLine()).toMatchObject({
    "aria-expanded": false,
    "aria-label": shown,
  });
  expect(phoneLine()).toMatchObject({
    accessibilityLabel: shown,
    accessibilityState: { expanded: false },
  });
  act(() => {
    webLine().onClick();
    phoneLine().onPress();
  });
  expect(webLine()["aria-expanded"]).toBe(true);
  expect(phoneLine().accessibilityState).toEqual({ expanded: true });
  expect(web.findAllByType("li")).toHaveLength(2);
  expect(said(web)).toBe(said(phone));
  expect(said(web)).toContain("Read 2 meetings' minutes");
  const open = ["line", "words", "steps", "symbol", "symbol"];
  expect(partsOnWeb(askStepsLook, web)).toEqual(open);
  expect(partsOnPhone(askStepsLook, phone)).toEqual(open);
  act(() => {
    webLine().onClick();
    phoneLine().onPress();
  });
  expect(web.findAllByType("li")).toHaveLength(0);
  expect(partsOnPhone(askStepsLook, phone)).toEqual(["line", "words"]);
});
