import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CHANNEL_EDIT_WORDS, channelAccessPills } from "@repo/hooks";
import type { ChannelAccessOption } from "@repo/hooks/channel-access";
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

vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-who-choices")>()),
  useWhoLooks: () => () => ({
    src: null,
    tint: null,
    color: null,
    title: null,
  }),
}));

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
