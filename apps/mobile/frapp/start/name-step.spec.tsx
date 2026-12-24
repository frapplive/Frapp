import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const said = vi.hoisted(() => ({ toast: vi.fn() }));
const house = vi.hoisted(() => ({ view: {} as Record<string, unknown> }));
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("../house/house", () => ({
  useHouse: (view: Record<string, unknown>) => {
    house.view = view;
    return { arrived: true, hurry: () => undefined };
  },
}));

import { roomOfAChapter } from "@repo/hooks/start-house";
import type { NameStepState } from "@repo/hooks/use-name-step";
import { NICKNAME_COPY, REAL_NAME_COPY, START_WORDS } from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "../ui/provider";
import type { HeldPhoto } from "./held-photo";
import { NameStep } from "./name-step";

const JOIN = "Join Kappa Tau Gamma";

/** The name step's screen; what it holds is `use-name-step.spec.ts`'s. */
describe("who you are", () => {
  let tree: ReactTestRenderer | undefined;
  const { find, press } = pressByLabel(() => tree!);
  const onAction = vi.fn();
  const pick = vi.fn();
  const type = vi.fn();
  const leaveBox = vi.fn();

  const draw = ({
    named,
    photo,
    ...step
  }: {
    named?: Partial<NameStepState>;
    photo?: Partial<HeldPhoto>;
  } & Partial<
    Omit<Parameters<typeof NameStep>[0], "named" | "photo">
  > = {}) => {
    act(() => {
      tree = create(
        <FrappUi>
          <NameStep
            named={
              {
                known: true,
                asks: true,
                ready: true,
                name: { first: "Casey", last: "Rowe" },
                shown: "Casey Rowe",
                photo: null,
                failure: null,
                readAgain: null,
                keepOld: null,
                lineFor: () => null,
                type,
                leaveBox,
                ...named,
              } as unknown as NameStepState
            }
            photo={
              {
                picking: false,
                picked: false,
                print: null,
                pick,
                ...photo,
              } as unknown as HeldPhoto
            }
            room={(you) => roomOfAChapter({ name: "Kappa Tau Gamma" }, { you })}
            action={JOIN}
            onAction={onAction}
            {...step}
          />
        </FrappUi>,
      );
    });
    return screenText(tree!);
  };
  const box = (label: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === label,
    ).props;

  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("asks for a first and a last name, and does what its button says", async () => {
    const words = draw();
    expect(words).toContain(START_WORDS.nameTitle);
    act(() => box(REAL_NAME_COPY.firstLabel).onChangeText("Cassandra"));
    expect(type).toHaveBeenCalledWith("first", "Cassandra");
    act(() => box(REAL_NAME_COPY.lastLabel).onBlur());
    expect(leaveBox).toHaveBeenCalledWith("last");
    await press(JOIN);
    act(() => box(REAL_NAME_COPY.lastLabel).onSubmitEditing());
    expect(onAction).toHaveBeenCalledTimes(2);
  });

  it("puts them in their frame over the fire, waiting for them on an invite", () => {
    draw({ photo: { print: "data:image/jpeg;base64,AAAA" }, waiting: true });
    expect(house.view.you).toEqual({
      initials: "CR",
      photo: "data:image/jpeg;base64,AAAA",
      waiting: true,
    });
    // Drawn as a ping of them, and read out as one line.
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel ===
          `${START_WORDS.waitingOn}${START_WORDS.you}`,
      ).length,
    ).toBeGreaterThan(0);
  });

  it("is only their name and the button where the name is theirs already", async () => {
    const words = draw({ named: { asks: false } });
    expect(words).toContain("Casey Rowe");
    expect(
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput"),
    ).toHaveLength(0);
    await press(JOIN);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("does nothing until there is a name, and says what is wrong with one", async () => {
    const words = draw({
      named: {
        ready: false,
        lineFor: (part) => (part === "last" ? REAL_NAME_COPY.notAName : null),
      },
    });
    expect(words).toContain(REAL_NAME_COPY.notAName);
    await press(JOIN);
    act(() => box(REAL_NAME_COPY.lastLabel).onSubmitEditing());
    expect(onAction).not.toHaveBeenCalled();
  });

  it("holds still while it is done: nothing pressed twice, changed or left", async () => {
    draw({ doing: true, back: vi.fn() });
    expect(box(REAL_NAME_COPY.firstLabel).editable).toBe(false);
    act(() => box(REAL_NAME_COPY.lastLabel).onSubmitEditing());
    expect(onAction).not.toHaveBeenCalled();
    expect(find(START_WORDS.back)).toHaveLength(0);
    expect(find(START_WORDS.addPhoto)[0]!.props.disabled).toBe(true);
  });

  it("offers a photo quietly, and to change one that is there", async () => {
    draw();
    await press(START_WORDS.addPhoto);
    expect(pick).toHaveBeenCalledTimes(1);
    act(() => tree!.unmount());
    draw({ photo: { picked: true } });
    expect(find(START_WORDS.addPhoto)).toHaveLength(0);
    act(() => tree!.unmount());
    draw({ named: { photo: "https://example.com/casey.jpg" } });
    expect(find(START_WORDS.changePhoto)).toHaveLength(1);
  });

  it("offers to keep an old name as the nickname (#8231)", async () => {
    const set = vi.fn();
    const label = NICKNAME_COPY.keepOld("Spitter");
    draw({ named: { keepOld: { label, checked: true, set } } });
    await press(label);
    expect(set).toHaveBeenCalledWith(false);
  });

  it("says the Terms only where its button agrees to them", () => {
    expect(draw()).not.toContain(START_WORDS.terms.terms);
    act(() => tree!.unmount());
    expect(draw({ agrees: true })).toContain(START_WORDS.terms.terms);
  });

  it("tries again what failed: reading the account, or what the button does", () => {
    const failure = { line: "Couldn't save your name.", retry: true };
    draw({ named: { failure } });
    said.toast.mock.calls[0]![0].retry();
    expect(onAction).toHaveBeenCalledTimes(1);
    act(() => tree!.unmount());
    said.toast.mockClear();
    const readAgain = vi.fn();
    draw({ named: { failure, readAgain } });
    said.toast.mock.calls[0]![0].retry();
    expect(readAgain).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
