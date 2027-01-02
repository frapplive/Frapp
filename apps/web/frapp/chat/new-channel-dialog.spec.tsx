import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  create: vi.fn(),
  permissions: [] as string[],
}));

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(vi.fn()),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  usePermissionList: () => state.permissions,
  useViewerUserId: () => "u-creator",
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMembers: () => ({ data: [], isLoading: false }),
  useMemberDisplayNames: () => ({
    byId: new Map(),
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
    choices: [],
    memberCount: 0,
    nameOf: () => "",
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
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useCreateChannel: () => ({ mutateAsync: state.create, isPending: false }),
  useChannelAccessOptions: (enabled: boolean) => ({
    data: enabled
      ? [{ entry: "tier:t1", kind: "tier", id: "t1", name: "Actives" }]
      : undefined,
  }),
}));

import { CHAPTER_CHANNELS_WORDS as WORDS } from "@repo/hooks";
import { CHANNEL_SETTINGS_COPY } from "@repo/validation";
import { NewChannelDialog } from "./new-channel-dialog";

const CATEGORIES = [
  {
    id: "k1",
    name: "Committees",
    display_order: 0,
    who_can_see: ["tier:t1"],
    who_can_post: null,
  },
];

function open() {
  render(
    <NewChannelDialog
      open
      onOpenChange={vi.fn()}
      categories={CATEGORIES}
      startCategoryId="k1"
    />,
  );
}

/** New channel (#7899 row 12): what it's for, and who can see and post. */
describe("NewChannelDialog", () => {
  beforeEach(() => {
    state.create.mockReset();
    state.create.mockResolvedValue({ id: "new" });
    state.permissions = ["channels:create"];
  });

  it("asks for a description, with no line restating what it does and no Private switch (#8451)", () => {
    open();
    expect(
      screen.getByLabelText(CHANNEL_SETTINGS_COPY.description),
    ).toBeInTheDocument();
    expect(screen.queryByText(/copies its category/)).toBeNull();
    expect(screen.queryByRole("switch", { name: /private/i })).toBeNull();
  });

  it("asks who can see and post only of whoever may manage channels", () => {
    open();
    expect(screen.queryByText("Permissions")).toBeNull();
    expect(screen.queryByText(CHANNEL_SETTINGS_COPY.canSee)).toBeNull();
  });

  it("shows the category's lists to an officer, and sends them only once changed", async () => {
    state.permissions = ["channels:create", "channels:manage"];
    open();
    const permissions = screen.getByRole("group", { name: "Permissions" });
    expect(within(permissions).getByText("Can see")).toBeInTheDocument();
    expect(within(permissions).getByText("Can post")).toBeInTheDocument();
    expect(screen.getByText("Actives")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(WORDS.channelName), "study");
    await user.type(
      screen.getByLabelText(CHANNEL_SETTINGS_COPY.description),
      "Exam prep",
    );
    await user.click(screen.getByRole("button", { name: WORDS.create }));
    expect(state.create).toHaveBeenCalledWith({
      name: "study",
      description: "Exam prep",
      type: "ROLE_GATED",
      category_id: "k1",
    });
  });

  it("closes on Escape when untouched and asks before discarding typed fields", async () => {
    const onOpenChange = vi.fn();
    render(
      <NewChannelDialog
        open
        onOpenChange={onOpenChange}
        categories={CATEGORIES}
        startCategoryId="k1"
      />,
    );
    const user = userEvent.setup();
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);

    onOpenChange.mockReset();
    await user.type(screen.getByLabelText(WORDS.channelName), "study");
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Discard your changes?" }),
    ).toBeInTheDocument();
  });
});
