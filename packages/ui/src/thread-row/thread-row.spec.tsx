import { act } from "react-test-renderer";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, partsOnWeb } from "../../testing/parts";
import {
  createSwipeClaim,
  SwipeClaimProvider,
} from "../swipe-claim/swipe-claim.phone";
import { threadRowLook } from "./thread-row.look";
import { ThreadRow as PhoneRow } from "./thread-row.phone";
import { threadRowStates } from "./thread-row.states";
import { ThreadRow as WebRow } from "./thread-row.web";

describe.each(Object.entries(threadRowStates))("%s", (_, state) => {
  it("looks alike on both but for a finger's room, and opens the thread", () => {
    const open = vi.fn();
    const web = draw(WebRow, { ...state, onClick: open });
    const phone = draw(PhoneRow, { ...state, onPress: open });
    const { onWeb, onPhone } = drawnAlike(
      threadRowLook,
      web,
      phone,
      undefined,
      {
        by: "touch",
        from: state.from === "face" ? "faceByTouch" : "channelByTouch",
      },
    );
    expect(onWeb).toEqual(onPhone);
    // The line carries on to the next row but the last.
    expect(partsOnWeb(threadRowLook, web)).toEqual([
      "frame",
      "elbow",
      ...(state.last ? [] : ["trunk"]),
      "title",
    ]);
    const { props } = phone.findByType(Pressable);
    expect(props.accessibilityLabel).toBe(state.label ?? state.title);
    act(() => {
      web.findByType("button").props.onClick();
      props.onPress();
    });
    expect(open).toHaveBeenCalledTimes(2);
  });
});

const onWeb = (it: Partial<Parameters<typeof WebRow>[0]>) =>
  draw(WebRow, { title: "Banner", last: true, onClick: vi.fn(), ...it });

it("counts for the list's unread pills until it is what the page shows", () => {
  const props = (root: ReturnType<typeof draw>) =>
    root.findByType("button").props;
  expect(props(onWeb({}))["data-unread"]).toBeUndefined();
  expect(props(onWeb({ state: "unread" }))["data-unread"]).toBe("true");
  const open = props(onWeb({ state: "unread", shown: "page" }));
  expect(open["data-unread"]).toBeUndefined();
  expect(open["aria-current"]).toBe("page");
});

it("is in the chapter's color on the page, and grey for the panel beside it", () => {
  const worn = (shown?: "page" | "panel") =>
    onWeb({ shown }).findByType("button").props;
  expect(worn("page").className).toContain("--is-current");
  expect(worn("panel").className).toContain("--is-held");
  expect(worn("panel")["aria-current"]).toBe("true");
  // Neither changes under the pointer.
  expect(worn("page").className).not.toContain("--hover");
  expect(worn("panel").className).not.toContain("--hover");
  expect(worn().className).toContain("--hover-fill");
});

it("leaves a press that was a swipe's to the swipe", () => {
  const open = vi.fn();
  const claim = createSwipeClaim(() => 0);
  const row = draw(
    () => (
      <SwipeClaimProvider value={claim}>
        <PhoneRow title="Banner" last onPress={open} />
      </SwipeClaimProvider>
    ),
    {},
  ).findByType(Pressable);
  claim.claim();
  act(() => row.props.onPress());
  expect(open).not.toHaveBeenCalled();
  claim.begin();
  act(() => row.props.onPress());
  expect(open).toHaveBeenCalledOnce();
});
