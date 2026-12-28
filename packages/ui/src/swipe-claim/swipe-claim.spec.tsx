import { timing } from "@repo/theme/phone";
import { Pressable, Text } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw } from "../../testing/parts";
import { CardPress } from "../card-press/card-press.phone";
import { FoldLine } from "../fold-line/fold-line.phone";
import { foldLineStates } from "../fold-line/fold-line.states";
import { LongPress } from "../menu/menu.phone";
import { Notification } from "../notification/notification.phone";
import { notificationStates } from "../notification/notification.states";
import {
  createSwipeClaim,
  guardedBySwipe,
  SwipeClaimProvider,
  type SwipeClaim,
} from "./swipe-claim.phone";

vi.mock("../haptics/haptics.phone", () => ({ pressHaptic: vi.fn() }));

describe("a swipe's claim on its touch", () => {
  it("lets a plain tap through: the pan never activated", () => {
    const claim = createSwipeClaim(() => 1_000);
    claim.begin();
    // A tap still finalizes the pan, which never took it over.
    claim.release();
    expect(claim.isClaimed()).toBe(false);
  });

  it("holds from activation until the next touch begins", () => {
    let now = 1_000;
    const claim = createSwipeClaim(() => now);
    claim.begin();
    claim.claim();
    expect(claim.isClaimed()).toBe(true);
    now += 5_000;
    expect(claim.isClaimed()).toBe(true);
    claim.release();
    // The row's release can reach the JS thread late, after Messages mounts.
    now += timing.swipeKept - 1;
    expect(claim.isClaimed()).toBe(true);
    claim.begin();
    expect(claim.isClaimed()).toBe(false);
  });

  it("lapses on its own a moment after release if no touch follows", () => {
    let now = 1_000;
    const claim = createSwipeClaim(() => now);
    claim.claim();
    claim.release();
    now += timing.swipeKept;
    expect(claim.isClaimed()).toBe(false);
    // The next touch's finalize leaves nothing behind.
    claim.release();
    expect(claim.isClaimed()).toBe(false);
  });

  it("drops a guarded handler only while claimed, and leaves it as given outside a swipe", () => {
    const claim = createSwipeClaim(() => 0);
    const onPress = vi.fn();
    const guarded = guardedBySwipe(claim, onPress)!;
    claim.claim();
    guarded("event");
    expect(onPress).not.toHaveBeenCalled();
    claim.begin();
    guarded("event");
    expect(onPress).toHaveBeenCalledWith("event");

    expect(guardedBySwipe(null, onPress)).toBe(onPress);
    expect(guardedBySwipe(claim, undefined)).toBeUndefined();
  });
});

describe("a part that chat home's swipe can start on", () => {
  const onPress = vi.fn();
  const claimed = createSwipeClaim(() => 0);
  claimed.claim();
  const inside = <Text>Set up tables</Text>;
  it.each([
    [
      "a card",
      <CardPress key="a" label="Set up tables" onPress={onPress}>
        {inside}
      </CardPress>,
    ],
    [
      "a thing with a menu",
      <LongPress key="b" label="general" entries={[]} onPress={onPress}>
        {inside}
      </LongPress>,
    ],
    [
      "a line that folds",
      <FoldLine
        key="c"
        {...foldLineStates["more to show"]!}
        onPress={onPress}
      />,
    ],
    [
      "a notification",
      <Notification
        key="d"
        item={notificationStates.unread!}
        crest={1}
        onPress={onPress}
      />,
    ],
  ])("%s opens nothing under it", (_, part) => {
    onPress.mockClear();
    const Under = ({ claim }: { claim: SwipeClaim }) => (
      <SwipeClaimProvider value={claim}>{part}</SwipeClaimProvider>
    );
    const press = (claim: SwipeClaim) =>
      draw(Under, { claim }).findByType(Pressable).props.onPress();
    press(claimed);
    expect(onPress).not.toHaveBeenCalled();
    press(createSwipeClaim(() => 0));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
