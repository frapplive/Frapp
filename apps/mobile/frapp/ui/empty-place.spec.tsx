import type { ReactElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * An empty place on the phone (#9088, web's `empty-place.spec.tsx`): its line,
 * and a button and a + only for someone who can add.
 */
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { CLEAR_SEARCH, EMPTY_PLACES } from "@repo/validation";
import { EmptyPlace, NothingFound } from "@/frapp/ui/empty-place";
import { Button, IconButton } from "@/frapp/ui/button";
import { Header } from "@/frapp/ui/header";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { screenText } from "@/test/screen-text";

const { photos } = EMPTY_PLACES;

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});
const draw = (screen: ReactElement) =>
  act(async () => {
    tree = create(<FrappUi>{screen}</FrappUi>);
  });
const pressables = () =>
  tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
const button = (label: string) =>
  pressables().find((node) => node.props.accessibilityLabel === label);
const picture = () =>
  pressables().find((node) => node.props.accessible === false);

describe("EmptyPlace on the phone", () => {
  it("adds from the button and from the picture, which a screen reader skips", async () => {
    const add = vi.fn();
    await draw(<EmptyPlace place="photos" onAdd={add} />);
    expect(screenText(tree!)).toContain(photos.line);
    await act(async () => button(photos.add)!.props.onPress({}));
    await act(async () => picture()!.props.onPress({}));
    // Never with the press itself, which a page would take for its day.
    expect(add.mock.calls).toEqual([[], []]);
  });

  it("offers nothing to someone who can't add", async () => {
    await draw(<EmptyPlace place="photos" />);
    expect(screenText(tree!)).toContain(photos.line);
    expect(pressables()).toHaveLength(0);
  });

  it("stills the picture while the button can't be pressed", async () => {
    await draw(
      <EmptyPlace place="photos" onAdd={vi.fn()} unmet="Your plan is Late" />,
    );
    expect(button(photos.add)).toBeDefined();
    expect(picture()).toBeUndefined();
  });

  it("names what a search looked for, with the way back", async () => {
    const clear = vi.fn();
    await draw(<NothingFound query="zebra" onClear={clear} />);
    expect(screenText(tree!)).toContain('Nothing for "zebra"');
    await act(async () => button(CLEAR_SEARCH)!.props.onPress());
    expect(clear).toHaveBeenCalledOnce();
  });
});

describe("the screen's one white button", () => {
  const screen = (action: ReactElement, body: ReactElement) =>
    draw(
      <Screen header={<Header title="Photos" action={action} />}>
        {body}
      </Screen>,
    );
  const adding = () =>
    pressables().filter((node) => node.props.accessibilityLabel === photos.add);
  const worded = (
    <Button variant="main" label={photos.add} onPress={() => {}} />
  );

  it("moves from the header to the empty place, and back with the first item", async () => {
    await screen(worded, <EmptyPlace place="photos" onAdd={vi.fn()} />);
    expect(adding()).toHaveLength(1);
    act(() => tree!.unmount());
    await screen(worded, <EmptyPlace place="photos" />);
    expect(adding()).toHaveLength(1);
  });

  it("leaves a header's round + where it is", async () => {
    await screen(
      <IconButton symbol="plus" label={photos.add} onPress={() => {}} />,
      <EmptyPlace place="photos" onAdd={vi.fn()} />,
    );
    expect(adding()).toHaveLength(2);
  });
});
