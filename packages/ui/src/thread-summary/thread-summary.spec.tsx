import { act } from "react-test-renderer";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { pressTag } from "../press-name/press-name.phone";
import { pressAttributes } from "../press-name/press-name.web";
import { threadSummaryLook } from "./thread-summary.look";
import { ThreadSummary as PhoneSummary } from "./thread-summary.phone";
import { threadSummaryStates } from "./thread-summary.states";
import { ThreadSummary as WebSummary } from "./thread-summary.web";

describe.each(Object.entries(threadSummaryStates))("%s", (_, state) => {
  it("looks alike on both, and opens the replies", () => {
    const open = vi.fn();
    const web = draw(WebSummary, { ...state, onClick: open });
    const phone = draw(PhoneSummary, { ...state, onPress: open });
    const { onWeb, onPhone } = drawnAlike(threadSummaryLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(onWeb.map(([part]) => part)).toEqual(["frame", "words", "count"]);
    expect(web.findByType("button").props).toMatchObject(
      pressAttributes("Thread summary"),
    );
    expect(phone.findByType(Pressable).props).toMatchObject(
      pressTag("Thread summary"),
    );
    act(() => {
      web.findByType("button").props.onClick({});
      phone.findByType(Pressable).props.onPress({});
    });
    expect(open).toHaveBeenCalledTimes(2);
  });
});

it("is called by its count and when the last came", () => {
  const phone = draw(PhoneSummary, {
    ...threadSummaryStates["two people answered"]!,
    onPress: vi.fn(),
  });
  expect(phone.findByType(Pressable).props.accessibilityLabel).toBe(
    "3 replies, Last reply today at 4 PM",
  );
});
