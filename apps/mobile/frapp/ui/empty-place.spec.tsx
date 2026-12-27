import type { ReactElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

/** A screen draws one white button, the bar's or the empty place's (#9088). */
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { EMPTY_PLACES } from "@repo/validation";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Header } from "@/frapp/ui/header";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";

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

describe("the screen's one white button", () => {
  const add = vi.fn();
  const album = (photosIn: boolean) => (
    <FrappUi>
      <Screen
        header={<Header title="Photos" />}
        bar={{ main: { label: photos.add, onPress: add } }}
      >
        <EmptyPlace place="photos" onAdd={photosIn ? undefined : vi.fn()} />
      </Screen>
    </FrappUi>
  );
  const adding = () =>
    pressables().filter((node) => node.props.accessibilityLabel === photos.add);

  it("moves from the bar to the empty place, and back with the first item", async () => {
    await act(async () => {
      tree = create(album(false));
    });
    expect(adding()).toHaveLength(1);
    await act(async () => adding()[0]!.props.onPress({}));
    // The one left is the picture's, and the page still has its way back.
    expect(add).not.toHaveBeenCalled();
    expect(button("Back")).toBeDefined();

    await act(async () => tree!.update(album(true)));
    expect(adding()).toHaveLength(1);
    await act(async () => adding()[0]!.props.onPress({}));
    expect(add).toHaveBeenCalledOnce();
  });

  it("leaves a header's own button where it is", async () => {
    await draw(
      <Screen
        header={
          <Header
            title="Photos"
            more={[{ label: photos.add, icon: "plus", onSelect: vi.fn() }]}
          />
        }
      >
        <EmptyPlace place="photos" onAdd={vi.fn()} />
      </Screen>,
    );
    expect(adding()).toHaveLength(2);
  });
});
