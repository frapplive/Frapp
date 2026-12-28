import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { Button as PhoneButton } from "../button/button.phone";
import { Button as WebButton } from "../button/button.web";
import { selectionHaptic } from "../haptics/haptics.phone";
import { HoverWords } from "../hover-word/hover-word.web";
import { answerPillsLook } from "./answer-pills.look";
import { AnswerPills as PhonePills } from "./answer-pills.phone";
import { answerPillsStates } from "./answer-pills.states";
import { AnswerPills as WebPills } from "./answer-pills.web";

vi.mock("../haptics/haptics.phone", () => ({
  commitHaptic: vi.fn(),
  selectionHaptic: vi.fn(),
}));

const drawn = (state: (typeof answerPillsStates)[string]) => {
  const onPick = vi.fn();
  const props = { ...state, onPick, label: "Your vote", track: "vote" };
  return {
    onPick,
    web: draw(HoverWords, { children: <WebPills {...props} /> }),
    phone: draw(PhonePills, props),
  };
};

describe.each(Object.entries(answerPillsStates))("%s", (_, state) => {
  const { onPick, web, phone } = drawn(state);
  const [onPhone, onWeb] = [
    phone.findAllByType(PhoneButton),
    web.findAllByType(WebButton),
  ];

  it("lays its answers out alike on both", () => {
    const both = drawnAlike(answerPillsLook, web, phone);
    expect(both.onWeb).toHaveLength(1 + state.options.length);
    expect(both.onWeb).toEqual(both.onPhone);
    expect(words(phone)).toEqual(words(web));
  });

  it("makes each the same button, white once it is the one given", () => {
    const looks = (at: typeof onPhone) =>
      at.map(({ props: { variant, symbol, size, picked, wide } }) => ({
        variant,
        symbol,
        size,
        picked,
        wide,
      }));
    expect(looks(onPhone)).toEqual(looks(onWeb));
    expect(onPhone.map(({ props }) => props.variant)).toEqual(
      state.options.map(({ picked }) => (picked ? "main" : "quiet")),
    );
  });

  it("records every answer's press under one name", () => {
    for (const { props } of [...onPhone, ...onWeb])
      expect(props.track).toBe("vote");
  });

  it("answers, and goes on with the one given only on a page of its own", () => {
    const given = state.options.filter(({ picked }) => picked).length;
    const answers = state.options.length - (state.size === "stage" ? 0 : given);
    for (const { props } of onPhone) props.onPress();
    expect(onPick).toHaveBeenCalledTimes(answers);
    expect(selectionHaptic).toHaveBeenCalledTimes(state.options.length - given);
    for (const { props } of onWeb) props.onClick();
    expect(onPick).toHaveBeenCalledTimes(2 * answers);
    vi.mocked(selectionHaptic).mockClear();
  });
});
