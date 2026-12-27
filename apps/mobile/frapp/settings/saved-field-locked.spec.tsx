import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Switch as NativeSwitch, Text } from "react-native";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { LOCKED_WORDS } from "@repo/validation";
import { SavedField, SavedNumberRow } from "@/frapp/settings/saved-field";
import { LockedHere } from "@repo/ui/phone/locked";
import { FrappUi } from "@/frapp/ui/provider";
import { Switch } from "@repo/ui/phone/switch";
import { drawnSymbols } from "@/test/symbols";

let tree: ReactTestRenderer | undefined;
const draw = async (ui: React.ReactElement) => {
  await act(async () => {
    tree = create(<FrappUi>{ui}</FrappUi>);
  });
};
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const pressables = (label: string) =>
  tree!.root.findAll(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  );
const texts = () =>
  tree!.root
    .findAllByType(Text)
    .map((node) => [node.props.children].flat().join(""));
const locks = () =>
  drawnSymbols(tree!.root).filter((symbol) => symbol.name === "lock");

describe("a page that locks whole (#8877)", () => {
  it("locks each control on it, and its word wins over the role's", async () => {
    await draw(
      <LockedHere value="Read only">
        <Switch
          label="Points"
          checked
          locked="Locked for your role"
          onCheckedChange={() => undefined}
        />
        <SavedNumberRow
          title="Goal"
          value="50"
          onSave={() => Promise.resolve(true as const)}
        />
      </LockedHere>,
    );
    expect(tree!.root.findAllByType(NativeSwitch)).toHaveLength(0);
    expect(texts()).toContain("50");
    expect(pressables("Read only")).toHaveLength(2);
  });
});

describe("a locked saved field", () => {
  const typed = () =>
    tree!.root.findAll((node) => typeof node.props.onChangeText === "function");

  it("draws the stored text as a fact under its label", async () => {
    await draw(
      <SavedField
        label="Name"
        value="Northfield"
        locked="Locked for your role"
        onSave={async () => true}
      />,
    );
    expect(typed()).toHaveLength(0);
    expect(texts()).toEqual(expect.arrayContaining(["Name", "Northfield"]));
    expect(pressables("Locked for your role")).toHaveLength(1);
  });

  it("says Not set for a blank one", async () => {
    await draw(
      <SavedField label="Donation link" value="  " locked onSave={vi.fn()} />,
    );
    expect(texts()).toContain(LOCKED_WORDS.notSet);
  });

  it("draws a number with its unit at the row's end, or what a blank means", async () => {
    await draw(
      <>
        <SavedNumberRow
          title="Needs follow-up after"
          value="3"
          unit="days"
          locked
          onSave={vi.fn()}
        />
        <SavedNumberRow
          title="Everyone"
          value=""
          unit="points"
          placeholder="No goal"
          locked
          onSave={vi.fn()}
        />
      </>,
    );
    expect(typed()).toHaveLength(0);
    expect(texts()).toEqual(expect.arrayContaining(["3 days", "No goal"]));
    expect(locks()).toHaveLength(2);
  });
});
