import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LOCKED_WORDS } from "@repo/validation";
import { SavedField, SavedNumberRow } from "../settings/saved-field";
import { HoverWords } from "./hover-word";
import { LockedHere, LockedValue, LockMark, ViewOnly } from "./locked";
import { Switch } from "./switch";

afterEach(cleanup);

/** Inside the window's provider, as on a screen. */
function drawn(ui: ReactNode) {
  return render(<HoverWords>{ui}</HoverWords>);
}

/**
 * A fact is not a control (Paul, 2026-12-14): what the viewer can't change
 * is its value in words with a lock whose word, on hover or focus, says why.
 * The phone's are `apps/mobile/frapp/ui/locked.tsx`.
 */
describe("a locked value", () => {
  it("draws the value and a lock named for why, and shows why on focus", async () => {
    const user = userEvent.setup();
    drawn(<LockedValue why="Your rank or higher">30 days</LockedValue>);
    const lock = screen.getByRole("button", { name: "Your rank or higher" });
    expect(lock).toHaveAttribute("data-locked");
    expect(lock.parentElement).toHaveTextContent(/^30 days$/);
    expect(screen.queryByRole("tooltip")).toBeNull();
    await user.tab();
    expect(lock).toHaveFocus();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Your rank or higher",
    );
  });

  it("says the plain reason when the screen gives none", () => {
    drawn(<LockMark />);
    expect(
      screen.getByRole("button", { name: LOCKED_WORDS.why }),
    ).toHaveAttribute("data-locked");
  });

  it("does nothing on a press: it is not a control", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: { preventDefault: () => void }) =>
      event.preventDefault(),
    );
    drawn(
      <form onSubmit={onSubmit}>
        <LockMark why="Why" />
      </form>,
    );
    await user.click(screen.getByRole("button", { name: "Why" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("marks a part the viewer can only read as View only, with the lock", () => {
    drawn(<ViewOnly why="Locked for your role" />);
    const mark = screen.getByRole("button", {
      name: `${LOCKED_WORDS.viewOnly}. Locked for your role`,
    });
    expect(mark).toHaveAttribute("data-view-only");
    expect(mark).toHaveTextContent(LOCKED_WORDS.viewOnly);
    expect(screen.queryByText("Locked for your role")).toBeNull();
  });

  it("gives View only the plain reason when the screen gives none", () => {
    drawn(<ViewOnly />);
    expect(
      screen.getByRole("button", {
        name: `${LOCKED_WORDS.viewOnly}. ${LOCKED_WORDS.why}`,
      }),
    ).toBeInTheDocument();
  });
});

describe("a page that locks whole (#8877)", () => {
  it("draws no View only, which the page's own row already says", () => {
    drawn(
      <LockedHere value="Read only">
        <ViewOnly />
      </LockedHere>,
    );
    expect(screen.queryByText(LOCKED_WORDS.viewOnly)).toBeNull();
  });

  it("locks each control on it, and its word wins over the role's", () => {
    drawn(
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
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Read only" })).toHaveLength(
      2,
    );
  });
});

describe("a locked switch", () => {
  it("is On or Off with a lock, never a greyed switch", () => {
    drawn(
      <Switch
        label="Show Greek letters"
        checked
        locked="Locked for your role"
        onCheckedChange={() => undefined}
      />,
    );
    expect(screen.queryByRole("switch")).toBeNull();
    const lock = screen.getByRole("button", {
      name: "Locked for your role",
    });
    expect(lock.parentElement).toHaveTextContent(
      new RegExp(`^${LOCKED_WORDS.on}$`),
    );
  });

  it("takes `true` for the plain reason, and stays a switch when unlocked", () => {
    drawn(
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
    const lock = screen.getByRole("button", { name: LOCKED_WORDS.why });
    expect(lock.parentElement).toHaveTextContent(
      new RegExp(`^${LOCKED_WORDS.off}$`),
    );
    expect(screen.queryByRole("switch", { name: "Off one" })).toBeNull();
    // `disabled` is for a moment (offline, a save out): still the switch.
    expect(screen.getByRole("switch", { name: "Open one" })).toBeDisabled();
  });
});

describe("a locked saved field", () => {
  it("draws the stored text as a fact under its label", () => {
    drawn(
      <SavedField
        label="Name"
        value="Northfield"
        locked="Locked for your role"
        onSave={async () => true}
      />,
    );
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("Name")).toBeInTheDocument();
    const lock = screen.getByRole("button", {
      name: "Locked for your role",
    });
    expect(lock.parentElement).toHaveTextContent(/^Northfield$/);
  });

  it("says Not set for a blank one, with the plain reason for `true`", () => {
    drawn(
      <SavedField label="Donation link" value="  " locked onSave={vi.fn()} />,
    );
    const lock = screen.getByRole("button", { name: LOCKED_WORDS.why });
    expect(lock.parentElement).toHaveTextContent(
      new RegExp(`^${LOCKED_WORDS.notSet}$`),
    );
  });

  it("stays a field, held, when only disabled", () => {
    drawn(
      <SavedField
        label="Name"
        value="Northfield"
        disabled
        locked={false}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByRole("textbox", { name: "Name" })).toBeDisabled();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("draws a number with its unit at the row's end", () => {
    drawn(
      <SavedNumberRow
        title="Needs follow-up after"
        value="3"
        unit="days"
        locked="Your rank or higher"
        onSave={vi.fn()}
      />,
    );
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("Needs follow-up after")).toBeInTheDocument();
    const lock = screen.getByRole("button", { name: "Your rank or higher" });
    expect(lock.parentElement).toHaveTextContent(/^3 days$/);
  });

  it("says what a blank number means, or Not set without one", () => {
    drawn(
      <>
        <SavedNumberRow
          title="Everyone"
          value=""
          unit="points"
          placeholder="No goal"
          locked
          onSave={vi.fn()}
        />
        <SavedNumberRow title="Adjustments" value=" " locked onSave={vi.fn()} />
      </>,
    );
    expect(screen.queryByRole("textbox")).toBeNull();
    const values = screen
      .getAllByRole("button", { name: LOCKED_WORDS.why })
      .map((lock) => lock.parentElement?.textContent);
    expect(values).toEqual(["No goal", LOCKED_WORDS.notSet]);
  });
});
