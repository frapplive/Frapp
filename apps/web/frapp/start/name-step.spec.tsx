import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { roomOfAChapter } from "@repo/hooks/start-house";
import type { NameStepState } from "@repo/hooks/use-name-step";
import type { HouseView } from "@repo/house-scene/view";
import { NICKNAME_COPY, REAL_NAME_COPY, START_WORDS } from "@repo/validation";

const said = vi.hoisted(() => ({
  toast: vi.fn(),
  view: null as HouseView | null,
}));
vi.mock("next/navigation", () => ({ usePathname: () => null }));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("../house/house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: (view: HouseView) => {
    said.view = view;
    return { arrived: true, hurry: () => undefined };
  },
  useHouseStage: () => "up",
}));

import type { HeldPhoto } from "./held-photo";
import { NameStep } from "./name-step";

const JOIN = "Join Kappa Tau Gamma";

/** The name step's page; what it holds is `use-name-step.spec.ts`'s. */
describe("who you are", () => {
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
    cleanup();
    render(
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
            input: null,
            ...photo,
          } as unknown as HeldPhoto
        }
        room={(you) => roomOfAChapter({ name: "Kappa Tau Gamma" }, { you })}
        action={JOIN}
        onAction={onAction}
        {...step}
      />,
    );
  };
  const box = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
  const button = (name: string) =>
    screen.getByRole<HTMLButtonElement>("button", { name });

  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("asks for a first and a last name, and does what its button says", async () => {
    draw();
    expect(
      screen.getByRole("heading", { name: START_WORDS.nameTitle }),
    ).toBeVisible();
    await userEvent.type(box(REAL_NAME_COPY.firstLabel), "y");
    expect(type).toHaveBeenCalledWith("first", "Caseyy");
    await userEvent.click(box(REAL_NAME_COPY.lastLabel));
    expect(leaveBox).toHaveBeenCalledWith("first");
    await userEvent.click(button(JOIN));
    await userEvent.type(box(REAL_NAME_COPY.lastLabel), "{Enter}");
    expect(onAction).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["a computer, where typing can start at once", 1280, 800, true],
    ["a phone, whose keyboard would cover the room", 390, 844, false],
  ])("is ready to type in on %s", (_, width, height, ready) => {
    vi.stubGlobal("innerWidth", width);
    vi.stubGlobal("innerHeight", height);
    draw();
    expect(document.activeElement === box(REAL_NAME_COPY.firstLabel)).toBe(
      ready,
    );
    vi.unstubAllGlobals();
  });

  it("goes to the last name on Enter in the first, and does nothing yet", async () => {
    draw();
    await userEvent.type(box(REAL_NAME_COPY.firstLabel), "{Enter}");
    expect(box(REAL_NAME_COPY.lastLabel)).toHaveFocus();
    expect(onAction).not.toHaveBeenCalled();
  });

  it("counts Enter in the last name as leaving it, so what is wrong with it shows", async () => {
    draw({ named: { ready: false } });
    await userEvent.type(box(REAL_NAME_COPY.lastLabel), "7");
    expect(leaveBox).not.toHaveBeenCalledWith("last");
    await userEvent.keyboard("{Enter}");
    expect(leaveBox).toHaveBeenCalledWith("last");
    expect(onAction).not.toHaveBeenCalled();
  });

  it("goes back to the first name on Enter in the last, while that is still to give", async () => {
    draw({ named: { ready: false, unfinished: "first" } });
    await userEvent.type(box(REAL_NAME_COPY.lastLabel), "{Enter}");
    expect(box(REAL_NAME_COPY.firstLabel)).toHaveFocus();
    expect(onAction).not.toHaveBeenCalled();
  });

  it("fills their frame as they press, which is what moves while it is done", () => {
    draw({ waiting: true, doing: true });
    expect(said.view?.you).toMatchObject({ initials: "CR", waiting: false });
  });

  it("no longer says the chapter waits on them once they have pressed Join", () => {
    // Out of sight and out of a screen reader's way, with its place kept.
    const gone = () =>
      screen.getByRole("heading").closest(".fr\\:invisible") !== null;
    draw({ waiting: true });
    expect(gone()).toBe(false);
    cleanup();
    draw({ waiting: true, doing: true });
    expect(gone()).toBe(true);
    cleanup();
    // Setting up a chapter, nothing said it was waiting: its title stays.
    draw({ doing: true });
    expect(gone()).toBe(false);
  });

  it("puts them in their frame over the fire, waiting for them on an invite", () => {
    draw({ photo: { print: "data:image/jpeg;base64,AAAA" }, waiting: true });
    expect(said.view?.you).toEqual({
      initials: "CR",
      photo: "data:image/jpeg;base64,AAAA",
      waiting: true,
    });
    expect(
      screen.getByRole("heading", {
        name: `${START_WORDS.waitingOn}${START_WORDS.you}`,
      }),
    ).toBeVisible();
  });

  it("is only their name and the button where the name is theirs already", async () => {
    draw({ named: { asks: false } });
    expect(screen.getByRole("heading", { name: "Casey Rowe" })).toBeVisible();
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    await userEvent.click(button(JOIN));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("does nothing until there is a name, and says what is wrong with one", async () => {
    draw({
      named: {
        ready: false,
        lineFor: (part) => (part === "last" ? REAL_NAME_COPY.notAName : null),
      },
    });
    expect(screen.getByText(REAL_NAME_COPY.notAName)).toBeVisible();
    expect(box(REAL_NAME_COPY.lastLabel)).toHaveAccessibleDescription(
      REAL_NAME_COPY.notAName,
    );
    expect(box(REAL_NAME_COPY.firstLabel)).toBeValid();
    await userEvent.type(box(REAL_NAME_COPY.lastLabel), "{Enter}");
    expect(onAction).not.toHaveBeenCalled();
  });

  it("holds still while it is done: nothing pressed twice, changed or left", async () => {
    draw({ doing: true, back: vi.fn() });
    expect(box(REAL_NAME_COPY.firstLabel)).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: START_WORDS.back }),
    ).not.toBeInTheDocument();
    await userEvent.click(button(START_WORDS.addPhoto));
    expect(pick).not.toHaveBeenCalled();
  });

  it("offers a photo quietly, and to change one that is there", async () => {
    draw();
    await userEvent.click(button(START_WORDS.addPhoto));
    expect(pick).toHaveBeenCalledTimes(1);
    draw({ photo: { picked: true } });
    expect(
      screen.queryByRole("button", { name: START_WORDS.addPhoto }),
    ).not.toBeInTheDocument();
    draw({ named: { photo: "https://example.com/casey.jpg" } });
    expect(button(START_WORDS.changePhoto)).toBeVisible();
  });

  it("offers to keep an old name as the nickname (#8231)", async () => {
    const set = vi.fn();
    const label = NICKNAME_COPY.keepOld("Spitter");
    draw({ named: { keepOld: { label, offered: true, checked: true, set } } });
    const offer = () => screen.getByRole("checkbox", { name: label });
    expect(offer()).toBeVisible();
    await userEvent.click(offer());
    expect(set).toHaveBeenCalledWith(false);
    // Its place is there before it is, so nothing moves under their typing.
    draw({ named: { keepOld: { label, offered: false, checked: true, set } } });
    expect(offer().closest(".fr\\:invisible")).not.toBeNull();
  });

  it("says the Terms only where its button agrees to them", () => {
    draw();
    expect(
      screen.queryByRole("link", { name: START_WORDS.terms.terms }),
    ).not.toBeInTheDocument();
    draw({ agrees: true });
    expect(
      screen.getByRole("link", { name: START_WORDS.terms.terms }),
    ).toBeVisible();
  });

  it("tries again what failed: reading the account, or what the button does", () => {
    const failure = { line: "Couldn't save your name.", retry: true };
    draw({ named: { failure } });
    said.toast.mock.calls[0]![0].retry();
    expect(onAction).toHaveBeenCalledTimes(1);
    said.toast.mockClear();
    const readAgain = vi.fn();
    draw({ named: { failure, readAgain } });
    said.toast.mock.calls[0]![0].retry();
    expect(readAgain).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
