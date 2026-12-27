import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LOCKED_WORDS } from "@repo/validation";
import { SavedField, SavedNumberRow } from "./saved-field";
import { HoverWords } from "@repo/ui/web/hover-word";
import { LockedHere } from "@repo/ui/web/locked";
import { Switch } from "@repo/ui/web/switch";

afterEach(cleanup);

/** Inside the window's provider, as on a screen. */
function drawn(ui: ReactNode) {
  return render(<HoverWords>{ui}</HoverWords>);
}

describe("a page that locks whole (#8877)", () => {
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
