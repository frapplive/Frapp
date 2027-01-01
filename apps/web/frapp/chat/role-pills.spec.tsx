import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CHANNEL_EDIT_WORDS, channelAccessPills } from "@repo/hooks";
import {
  CHANNEL_ACCESS_EVERYONE,
  type ChannelAccessOption,
} from "@repo/hooks/channel-access";
import { RolePills } from "./role-pills";

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMembers: () => ({
    data: [
      { user_id: "u-alice", display_name: "Alice Chen" },
      { user_id: "u-bob", display_name: "Bob Diaz" },
    ],
    isLoading: false,
  }),
  useMemberDisplayNames: () => ({
    byId: new Map([
      ["u-alice", "Alice Chen"],
      ["u-bob", "Bob Diaz"],
    ]),
    avatarFor: () => null,
    avatarTintFor: () => null,
    roleColorFor: () => null,
    titleFor: () => null,
  }),
}));

vi.mock("@repo/hooks/use-class-words", () => ({
  useClassWords: () => ({
    classTerm: "Pledge class",
    orderTerm: "Fraternal order",
  }),
}));
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-who-choices")>()),
  useWhoChoices: () => ({
    choices: [
      { kind: "person", id: "u-alice", name: "Alice Chen" },
      { kind: "person", id: "u-bob", name: "Bob Diaz" },
    ],
    memberCount: 2,
    nameOf: (_kind: string, id: string) =>
      id === "u-alice" ? "Alice Chen" : "Bob Diaz",
    loading: false,
    failed: false,
  }),
  useWhoLooks: () => () => ({
    src: null,
    tint: null,
    color: null,
    title: null,
  }),
}));

describe("while who may see it is read", () => {
  it("holds a bar for each name and none of the words", () => {
    render(
      <RolePills
        question="see"
        everyone={false}
        pills={channelAccessPills(["tier:t1", "role:r1"], [])}
        options={[]}
        summary="1 person"
        coming
      />,
    );
    expect(
      screen.getByRole("status", {
        name: CHANNEL_EDIT_WORDS.accessLoading,
      }).children.length,
    ).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText("1 person")).toBeNull();
  });
});

const OPTIONS: ChannelAccessOption[] = [
  {
    entry: "tier:t1",
    kind: "tier",
    id: "t1",
    name: "Exec",
    color: null,
    tier_id: null,
    user_ids: ["u-alice"],
  },
  {
    entry: "role:r1",
    kind: "role",
    id: "r1",
    name: "Treasurer",
    color: "#22aa55",
    tier_id: "t1",
    user_ids: ["u-alice"],
  },
];

describe("RolePills (#8451)", () => {
  it("opens WhoFinder with people and toggles a person onto the list", async () => {
    const onChange = vi.fn();
    render(
      <RolePills
        question="see"
        everyone={false}
        pills={channelAccessPills(["tier:t1"], OPTIONS)}
        options={OPTIONS}
        summary="1 person · nobody else sees it. The President always can."
        onChange={onChange}
      />,
    );
    expect(
      screen.getByText(
        "1 person · nobody else sees it. The President always can.",
      ),
    ).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: CHANNEL_EDIT_WORDS.addTo("see") }),
    );
    await user.click(screen.getByRole("checkbox", { name: /Bob Diaz/ }));
    expect(onChange).toHaveBeenCalledWith(["tier:t1", "user:u-bob"]);
  });

  it("renders a Face inside a person pill", () => {
    render(
      <RolePills
        question="see"
        everyone={false}
        pills={channelAccessPills(
          ["user:u-alice"],
          OPTIONS,
          new Map([["u-alice", "Alice Chen"]]),
        )}
        options={OPTIONS}
      />,
    );
    expect(screen.getByText("Alice Chen")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Alice Chen" })).toBeInTheDocument();
  });

  it("leaves a pill a pill while its cross is away", () => {
    const at = (disabled: boolean) => (
      <RolePills
        question="see"
        everyone={false}
        pills={channelAccessPills(["tier:t1", "role:r1"], OPTIONS)}
        options={OPTIONS}
        onChange={vi.fn()}
        disabled={disabled}
      />
    );
    const isPill = () =>
      screen.getByText("Treasurer").closest(".ui-chip-frame--kind-pill");
    const { rerender } = render(at(false));
    expect(isPill()).not.toBeNull();
    rerender(at(true));
    expect(isPill()).not.toBeNull();
  });

  it("opens the channel back to everyone via the first row by click and by keyboard", async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <RolePills
        question="see"
        everyone={false}
        pills={channelAccessPills(["tier:t1"], OPTIONS)}
        options={OPTIONS}
        onChange={onChange}
      />,
    );
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: CHANNEL_EDIT_WORDS.addTo("see") }),
    );
    await user.click(
      screen.getByRole("checkbox", {
        name: CHANNEL_ACCESS_EVERYONE.see,
      }),
    );
    expect(onChange).toHaveBeenCalledWith(null);

    onChange.mockClear();
    rerender(
      <RolePills
        question="see"
        everyone={false}
        pills={channelAccessPills(["tier:t1"], OPTIONS)}
        options={OPTIONS}
        onChange={onChange}
      />,
    );
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("ignores ticks and Open to everyone while disabled (save in flight)", async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <RolePills
        question="see"
        everyone={false}
        pills={channelAccessPills(["tier:t1"], OPTIONS)}
        options={OPTIONS}
        onChange={onChange}
      />,
    );
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: CHANNEL_EDIT_WORDS.addTo("see") }),
    );
    rerender(
      <RolePills
        question="see"
        everyone={false}
        pills={channelAccessPills(["tier:t1"], OPTIONS)}
        options={OPTIONS}
        onChange={onChange}
        disabled
      />,
    );
    await user.click(screen.getByRole("checkbox", { name: /Bob Diaz/ }));
    await user.click(
      screen.getByRole("checkbox", {
        name: CHANNEL_ACCESS_EVERYONE.see,
      }),
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it("omits people from WhoFinder when allowPeople is false (categories)", async () => {
    render(
      <RolePills
        question="see"
        everyone={false}
        pills={channelAccessPills(["tier:t1"], OPTIONS)}
        options={OPTIONS}
        allowPeople={false}
        onChange={vi.fn()}
      />,
    );
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: CHANNEL_EDIT_WORDS.addTo("see") }),
    );
    expect(
      screen.getByRole("checkbox", { name: /Treasurer/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Bob Diaz" })).toBeNull();
  });

  it("collapses more than 12 pills to 10 plus 'and N more' and expands on click", async () => {
    const people = new Map(
      Array.from({ length: 14 }, (_, i) => [
        `u-${String(i).padStart(2, "0")}`,
        `Member ${String(i).padStart(2, "0")}`,
      ]),
    );
    const list = [...people.keys()].map((id) => `user:${id}`);
    render(
      <RolePills
        question="see"
        everyone={false}
        pills={channelAccessPills(list, OPTIONS, people)}
        options={OPTIONS}
      />,
    );
    expect(screen.getByText("Member 09")).toBeInTheDocument();
    expect(screen.queryByText("Member 10")).toBeNull();
    const more = screen.getByRole("button", { name: "and 4 more" });
    await userEvent.setup().click(more);
    expect(screen.getByText("Member 13")).toBeInTheDocument();
  });
});
