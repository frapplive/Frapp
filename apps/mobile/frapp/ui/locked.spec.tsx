import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Switch as NativeSwitch, Text } from "react-native";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { LOCKED_WORDS } from "@repo/validation";
import { SavedField, SavedNumberRow } from "@/frapp/settings/saved-field";
import { size } from "@repo/theme/phone";
import { LockedHere, LockedValue, LockMark, ViewOnly } from "@/frapp/ui/locked";
import { FrappUi } from "@/frapp/ui/provider";
import { Switch } from "@/frapp/ui/switch";
import { drawnSymbols } from "@/test/symbols";

/**
 * A fact is not a control (Paul, 2026-12-14): what the viewer can't change
 * is its value in words with a lock whose word, on a tap, says why. Web's
 * are `apps/web/frapp/ui/locked.tsx`.
 */
let tree: ReactTestRenderer | undefined;
const draw = async (ui: React.ReactElement) => {
  await act(async () => {
    tree = create(<FrappUi>{ui}</FrappUi>);
  });
};
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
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
const flat = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

describe("a locked value", () => {
  it("draws the value and a lock, and a tap on the lock shows why", async () => {
    vi.useFakeTimers();
    await draw(<LockedValue why="Your rank or higher">30 days</LockedValue>);
    expect(texts()).toContain("30 days");
    expect(locks()).toHaveLength(1);
    expect(texts()).not.toContain("Your rank or higher");
    const [lock] = pressables("Your rank or higher");
    act(() => lock!.props.onPress());
    expect(texts()).toContain("Your rank or higher");
  });

  it("says the plain reason when the screen gives none", async () => {
    await draw(<LockMark />);
    expect(pressables(LOCKED_WORDS.why)).toHaveLength(1);
  });

  it("reaches the touch size with a lock drawn smaller", async () => {
    await draw(<LockMark />);
    const [lock] = pressables(LOCKED_WORDS.why);
    const drawn = flat(lock!.props.style);
    const reach = lock!.props.hitSlop as {
      top: number;
      bottom: number;
      left: number;
      right: number;
    };
    expect(drawn.width).toBe(size.statusButton);
    expect(
      (drawn.width as number) + reach.left + reach.right,
    ).toBeGreaterThanOrEqual(size.touch);
    expect(
      (drawn.height as number) + reach.top + reach.bottom,
    ).toBeGreaterThanOrEqual(size.touch);
  });

  it("marks a part the viewer can only read as View only, with the lock", async () => {
    await draw(<ViewOnly why="Locked for your role" />);
    expect(texts()).toContain(LOCKED_WORDS.viewOnly);
    expect(locks()).toHaveLength(1);
    expect(
      pressables(`${LOCKED_WORDS.viewOnly}. Locked for your role`),
    ).toHaveLength(1);
  });
});

describe("a page that locks whole (#8877)", () => {
  it("draws no View only, which the page's own row already says", async () => {
    await draw(
      <LockedHere value="Read only">
        <ViewOnly />
      </LockedHere>,
    );
    expect(texts()).not.toContain(LOCKED_WORDS.viewOnly);
  });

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

describe("a locked switch", () => {
  it("is On or Off with a lock, never a greyed switch", async () => {
    await draw(
      <Switch
        label="Show Greek letters"
        checked
        locked="Locked for your role"
        onCheckedChange={() => undefined}
      />,
    );
    expect(tree!.root.findAllByType(NativeSwitch)).toHaveLength(0);
    expect(texts()).toContain(LOCKED_WORDS.on);
    expect(pressables("Locked for your role")).toHaveLength(1);
  });

  it("takes `true` for the plain reason, and stays a switch when unlocked", async () => {
    await draw(
      <>
        <Switch
          label="Off one"
          checked={false}
          locked
          onCheckedChange={() => undefined}
        />
        <Switch
          label="Open one"
          checked={false}
          locked={null}
          disabled
          onCheckedChange={() => undefined}
        />
      </>,
    );
    expect(texts()).toContain(LOCKED_WORDS.off);
    expect(pressables(LOCKED_WORDS.why)).toHaveLength(1);
    // `disabled` is for a moment (offline, a save out): still the switch.
    const [open] = tree!.root.findAllByType(NativeSwitch);
    expect(open!.props.disabled).toBe(true);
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
