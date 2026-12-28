import { act } from "react-test-renderer";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, said, styleOnPhone } from "../../testing/parts";
import { askSuggestionLook } from "./ask-suggestion.look";
import {
  ASK_SUGGESTION_HEIGHT,
  AskSuggestion as PhoneSuggestion,
} from "./ask-suggestion.phone";
import { askSuggestionStates } from "./ask-suggestion.states";
import { AskSuggestion as WebSuggestion } from "./ask-suggestion.web";

describe.each(Object.entries(askSuggestionStates))("%s", (_, state) => {
  it("looks alike on both, at rest and pressed, and is asked", () => {
    const pick = vi.fn();
    const web = draw(WebSuggestion, { ...state, onClick: pick });
    const phone = draw(PhoneSuggestion, { ...state, onPress: pick });
    for (const live of [undefined, "press"] as const) {
      const drawn = drawnAlike(askSuggestionLook, web, phone, live);
      expect(drawn.onWeb).toEqual(drawn.onPhone);
    }
    expect(said(web)).toBe(state.suggestion.text);
    expect(said(phone)).toBe(state.suggestion.text);
    act(() => {
      web.findByType("button").props.onClick();
      phone.findByType(Pressable).props.onPress();
    });
    expect(pick).toHaveBeenCalledTimes(2);
  });
});

it("is as tall as the room held for it", () => {
  const phone = draw(PhoneSuggestion, {
    ...askSuggestionStates["about an event"]!,
    onPress: vi.fn(),
  });
  expect(styleOnPhone(askSuggestionLook, phone, "frame").minHeight).toBe(
    ASK_SUGGESTION_HEIGHT,
  );
});
