import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NewMinutesRow } from "@repo/hooks/new-minutes";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";

/**
 * Link a meeting's sheet (#8302), web's popover
 * (`apps/web/frapp/minutes/link-meeting.tsx`), over the real
 * `useLinkMinutes` with its reads and writes stood in. The hook's own rules
 * are `link-minutes.hook.spec.tsx` in `@repo/hooks`.
 */
const state = vi.hoisted(() => ({
  list: {} as Record<string, unknown>,
  permissions: ["events:create"] as string[],
  link: vi.fn(),
  unlink: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async () => ({
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: undefined }),
}));
vi.mock("@repo/hooks/new-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/new-minutes")>()),
  useNewMinutes: () => state.list,
}));
vi.mock("@repo/hooks/use-meetings", () => ({
  useLinkMeetingEvent: () => ({ mutateAsync: state.link }),
  useUnlinkMeetingEvent: () => ({ mutateAsync: state.unlink }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  usePermissionList: () => state.permissions,
}));
// The roles and roster Everyone is counted from (#8816).
vi.mock("@repo/hooks/use-roles", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-roles")>()),
  useRoles: () => ({ data: [] }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMembers: () => ({ data: [], isError: false }),
}));
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-who-choices")>()),
  useWhoChoices: () => ({
    choices: [{ kind: "role", id: "r1", name: "Treasurer" }],
    nameOf: () => "Treasurer",
    loading: false,
    failed: false,
  }),
}));

import { LinkMeeting } from "@/frapp/minutes/link-meeting";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const row = (n: number): NewMinutesRow => ({
  eventId: `e${n}`,
  name: `Meeting ${n}`,
  day: { month: "Dec", date: "16" },
  color: "sky",
  when: "Wednesday, December 16 at 8:00 PM",
  opening: null,
  mark: null,
  taken: false,
});
const meeting = {
  id: "m1",
  status: "draft",
  event_name: "Minutes",
  event_start_time: new Date(2026, 11, 16, 20, 5).toISOString(),
} as MeetingMinutes;

describe("Link a meeting on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.permissions = ["events:create"];
    state.list = {
      rows: [1, 2, 3, 4, 5, 6].map(row),
      failed: false,
      error: null,
      retrying: false,
      retry: vi.fn(),
      markTaken: vi.fn(),
    };
    state.link = vi.fn(async () => ({}));
    state.unlink = vi.fn(async () => ({}));
    state.toast.mockReset();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const press = async (label: string) => {
    const target = tree!.root.findAll(
      (node) =>
        String(node.props.accessibilityLabel ?? "").startsWith(label) &&
        typeof node.props.onPress === "function",
    )[0];
    expect(target, label).toBeDefined();
    await act(async () => target!.props.onPress());
  };
  const open = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <LinkMeeting meeting={meeting} />
        </FrappUi>,
      );
    });
    await press("Link a meeting");
  };
  const nameField = () =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === "Name",
    );

  it("links the one tapped, closes, and offers Undo", async () => {
    await open();
    expect(screenText(tree!)).not.toContain("Meeting 6");
    await press("Show older");
    await press("Meeting 6");
    expect(state.link).toHaveBeenCalledWith({
      id: "m1",
      body: { event_id: "e6" },
    });
    expect(screenText(tree!)).not.toContain("Meeting 1");
    const said = state.toast.mock.calls[0]?.[0];
    expect(said).toMatchObject({
      line: "Linked to Meeting 6",
      action: { label: "Undo" },
    });
    await act(async () => said.action.onAction());
    expect(state.unlink).toHaveBeenCalledWith("m1");
  });

  it("adds a new meeting once it has a name, and Back keeps the name", async () => {
    await open();
    await press("Add it to the calendar");
    await press("Add and link");
    expect(state.link).not.toHaveBeenCalled();
    await act(async () => nameField().props.onChangeText("Budget huddle"));
    await press("Back");
    expect(screenText(tree!)).toContain("Meeting 1");
    await press("Add it to the calendar");
    expect(nameField().props.value).toBe("Budget huddle");
    await press("Add and link");
    expect(state.link.mock.calls[0]?.[0].body.new_event.name).toBe(
      "Budget huddle",
    );
  });

  it("says when there is nothing to link, and hides adding from who can't", async () => {
    state.permissions = [];
    state.list = { ...state.list, rows: [] };
    await open();
    const text = screenText(tree!);
    expect(text).toContain("No recent meetings without minutes");
    expect(text).not.toContain("Add it to the calendar");
  });
});
