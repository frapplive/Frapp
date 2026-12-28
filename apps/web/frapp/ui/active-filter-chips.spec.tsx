import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { anyFilterRow, type FilterRow } from "@repo/hooks/filter-rows";
import { ActiveFilterChips } from "@repo/ui/web/active-filter-chips";
import { FilterRowsBody } from "@repo/ui/web/filters";

afterEach(cleanup);

/** Two "any"-able filters kept in one state, set one patch at a time. */
function Harness({
  start,
  body = false,
}: {
  start: { owner: string | null; tag: string | null };
  body?: boolean;
}) {
  const [picks, setPicks] = useState(start);
  const set = (patch: Partial<typeof picks>) =>
    setPicks((current) => ({ ...current, ...patch }));
  const filters: FilterRow[] = [
    anyFilterRow({
      key: "owner",
      label: "Owner",
      anyLabel: "Anyone",
      options: [
        { value: "me", label: "You" },
        { value: "u2", label: "Ravi Shah" },
      ],
      value: picks.owner,
      onChange: (owner) => set({ owner }),
    }),
    anyFilterRow({
      key: "tag",
      label: "Tag",
      anyLabel: "Any tag",
      options: [{ value: "t1", label: "Soccer · 4", short: "Soccer" }],
      value: picks.tag,
      onChange: (tag) => set({ tag }),
    }),
  ];
  return body ? (
    <FilterRowsBody filters={filters} />
  ) : (
    <ActiveFilterChips filters={filters} />
  );
}

describe("ActiveFilterChips", () => {
  it("draws nothing while no filter is on", () => {
    const { container } = render(
      <Harness start={{ owner: null, tag: null }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("says each filter's row and its short value, with no Clear all for one", () => {
    render(<Harness start={{ owner: null, tag: "t1" }} />);
    const group = screen.getByRole("group", { name: "Filters on" });
    expect(group).toHaveTextContent("Tag Soccer");
    expect(
      screen.getByRole("button", { name: "Remove filter Tag: Soccer" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear all" })).toBeNull();
  });

  it("takes one filter away with its X", () => {
    render(<Harness start={{ owner: "u2", tag: "t1" }} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Remove filter Owner: Ravi Shah" }),
    );
    expect(
      screen.queryByRole("button", { name: /Remove filter Owner/ }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Remove filter Tag: Soccer" }),
    ).toBeInTheDocument();
  });

  it("clears every filter at once once two are on", () => {
    const { container } = render(
      <Harness start={{ owner: "me", tag: "t1" }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("FilterRowsBody", () => {
  it("names each row and shows its current value", () => {
    render(<Harness body start={{ owner: null, tag: "t1" }} />);
    expect(screen.getByText("Owner")).toBeInTheDocument();
    expect(screen.getByText("Anyone")).toBeInTheDocument();
    expect(screen.getByText("Soccer")).toBeInTheDocument();
  });
});
