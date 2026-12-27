import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CONTROL_WORDS, nothingMatchesLine } from "@repo/validation";
import { Field } from "@repo/ui/web/field";
import {
  MultiPicker,
  Picker,
  PICKER_SEARCH_PAST,
  type PickerOption,
} from "./picker";

const SORTS: PickerOption<"name" | "class" | "role">[] = [
  { value: "name", label: "Name" },
  { value: "class", label: "Pledge class" },
  { value: "role", label: "Role" },
];

const ROLES: PickerOption<string>[] = [
  "President",
  "Treasurer",
  "Recruitment Chair",
  "Stewardship Chair",
  "Philanthropy Chair",
  "Social Chair",
  "Scholarship Chair",
  "House Manager",
  "Historian",
  "Intramurals Chair",
].map((label) => ({ value: label.toLowerCase(), label }));

function Sort({ onChange }: { onChange?: (value: string) => void }) {
  const [value, setValue] = useState<"name" | "class" | "role">("name");
  return (
    <Picker
      label="Sorted by"
      value={value}
      options={SORTS}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

/**
 * The Picker (#6445): the one way to pick a value from a list. It shows what
 * is picked, picking is the commit, and a long list can be searched.
 */
describe("Picker", () => {
  it("shows the current value, named for what it picks", () => {
    render(<Sort />);
    expect(
      screen.getByRole("button", { name: "Sorted by, Name" }),
    ).toBeInTheDocument();
  });

  it("draws a picked pill as the quiet button, and an empty one dashed (#8315)", () => {
    render(
      <>
        <Sort />
        <Picker label="Role" value={null} options={SORTS} onChange={vi.fn()} />
      </>,
    );
    expect(screen.getByRole("button", { name: /Sorted by/ })).toHaveClass(
      "fr:border-transparent",
      "fr:bg-fill-control",
    );
    expect(screen.getByRole("button", { name: /Role/ })).toHaveClass(
      "fr:border-control-edge",
      "fr:border-dashed",
    );
  });

  it("opens a list with a check on the current one and no search for a short list", async () => {
    const user = userEvent.setup();
    render(<Sort />);
    await user.click(screen.getByRole("button", { name: /Sorted by/ }));
    const options = screen.getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Name",
      "Pledge class",
      "Role",
    ]);
    expect(options[0]?.querySelector("svg")).not.toBeNull();
    expect(options[1]?.querySelector("svg")).toBeNull();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("picks on a press, closes, and gives focus back to the pill", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Sort onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /Sorted by/ }));
    await user.click(screen.getByRole("option", { name: "Role" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("role");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    const pill = screen.getByRole("button", { name: "Sorted by, Role" });
    expect(pill).toHaveFocus();
  });

  it("is worked from the keyboard: arrows move, Enter picks, Escape leaves", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Sort onChange={onChange} />);
    const pill = screen.getByRole("button", { name: /Sorted by/ });
    pill.focus();
    await user.keyboard("{Enter}");
    expect(screen.getAllByRole("option")).toHaveLength(3);
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("class");

    await user.keyboard("{Enter}");
    expect(screen.getAllByRole("option")).toHaveLength(3);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Sorted by/ })).toHaveFocus();
  });

  it("says nothing changed when the current value is picked again", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Sort onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: /Sorted by/ }));
    await user.click(screen.getByRole("option", { name: "Name" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("is a dashed pill with its placeholder while nothing is picked", () => {
    render(
      <Picker
        label="Role"
        value={null}
        options={ROLES}
        placeholder="Add a role"
        onChange={() => {}}
      />,
    );
    const pill = screen.getByRole("button", { name: "Role, Add a role" });
    expect(pill).toHaveAttribute("data-empty");
    // The same pill as a filled one, dashed and with no fill, with its
    // chevron: the boards' `.chip.pk.mty`, and the phone's (#6681, #8315).
    expect(pill).toHaveClass(
      "fr:border-dashed",
      "fr:border-control-edge",
      "fr:bg-transparent",
      "fr:text-text-muted",
    );
    expect(pill.querySelector("svg")).not.toBeNull();
  });

  it(`shows a search line past ${PICKER_SEARCH_PAST} options, and one line when nothing matches`, async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Picker
        label="Role"
        value={null}
        options={ROLES}
        placeholder="Add a role"
        onChange={onChange}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Role/ }));
    const search = screen.getByPlaceholderText(CONTROL_WORDS.search);
    expect(search).toHaveFocus();
    await user.type(search, "chair");
    const shown = screen
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(shown).toHaveLength(6);
    expect(shown).not.toContain("President");

    await user.clear(search);
    await user.type(search, "zzz");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.getByText(nothingMatchesLine("zzz"))).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "histor{Enter}");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("historian");
  });

  it("matches the way the phone's picker does: by the start of each word, accents ignored, in the order given", async () => {
    const user = userEvent.setup();
    // The phone pins the same cases on `matchingOptions`
    // (apps/mobile/frapp/ui/components.spec.tsx).
    const people: PickerOption<string>[] = [
      { value: "vp", label: "Vice President" },
      { value: "jose", label: "José Ramírez", detail: "Recruitment Chair" },
      { value: "prev", label: "Previous Vice Chair" },
      ...ROLES,
    ];
    render(
      <Picker label="Who" value={null} options={people} onChange={vi.fn()} />,
    );
    await user.click(screen.getByRole("button", { name: /Who/ }));
    const search = screen.getByPlaceholderText(CONTROL_WORDS.search);
    const found = async (typed: string) => {
      await user.clear(search);
      await user.type(search, typed);
      return screen
        .queryAllByRole("option")
        .map((option) => option.textContent);
    };

    // Every word typed starts a word of the label, kept in the order given:
    // cmdk's own scorer would put the closer match first.
    expect(await found("vi pre")).toEqual([
      "Vice President",
      "Previous Vice Chair",
    ]);
    expect(await found("jose")).toEqual(["José RamírezRecruitment Chair"]);
    // The detail line is searched too.
    expect(await found("rec ch")).toEqual([
      "José RamírezRecruitment Chair",
      "Recruitment Chair",
    ]);
    // The middle of a word is not a match, nor letters merely in order.
    expect(await found("ice")).toEqual([]);
    expect(await found("vcp")).toEqual([]);
  });

  it("takes its name from the Field around it, with the value", () => {
    render(
      <Field label="Sorted by">
        <Picker value="class" options={SORTS} onChange={() => {}} />
      </Field>,
    );
    const pill = screen.getByRole("button", { name: "Sorted by Pledge class" });
    expect(within(pill).getByText("Pledge class")).toBeInTheDocument();
  });

  it("can't be opened while disabled", async () => {
    const user = userEvent.setup();
    render(
      <Picker
        label="Sorted by"
        value="name"
        options={SORTS}
        onChange={() => {}}
        disabled
      />,
    );
    await user.click(screen.getByRole("button", { name: /Sorted by/ }));
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
  });
});

/** Several from one list, each press its own commit (#7674). */
describe("MultiPicker", () => {
  function Voters() {
    const [ids, setIds] = useState(["active"]);
    const only = ids.length === 1;
    return (
      <MultiPicker
        label="Who votes"
        shown={only ? "Active" : `${ids.length} roles`}
        picked={(id) => ids.includes(id)}
        onToggle={(id) =>
          setIds((now) =>
            now.includes(id) ? now.filter((at) => at !== id) : [...now, id],
          )
        }
        options={[
          {
            value: "active",
            label: "Active",
            count: 47,
            spoken: "Active, 47 people",
            held: only ? "One role has to vote" : undefined,
          },
          {
            value: "senior",
            label: "Senior",
            count: 9,
            spoken: "Senior, 9 people",
          },
        ]}
      />
    );
  }

  it("stays open while several are ticked, and its pill says them", async () => {
    const user = userEvent.setup();
    render(<Voters />);
    await user.click(screen.getByRole("button", { name: "Who votes, Active" }));
    await user.click(screen.getByRole("option", { name: "Senior, 9 people" }));
    expect(
      screen
        .getAllByRole("option")
        .map((option) => option.getAttribute("aria-checked")),
    ).toEqual(["true", "true"]);
    await user.keyboard("{Escape}");
    expect(
      screen.getByRole("button", { name: "Who votes, 2 roles" }),
    ).toBeInTheDocument();
  });

  it("keeps an option that is held, and says why once it is pressed", async () => {
    const user = userEvent.setup();
    render(<Voters />);
    await user.click(screen.getByRole("button", { name: "Who votes, Active" }));
    const active = screen.getByRole("option", {
      name: "Active, 47 people. One role has to vote",
    });
    expect(screen.queryByText("One role has to vote")).toBeNull();
    await user.click(active);
    expect(active).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("One role has to vote")).toBeInTheDocument();
  });
});
