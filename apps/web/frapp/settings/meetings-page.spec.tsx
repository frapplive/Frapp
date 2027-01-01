import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  meetingsOn: true,
  sections: ["tldr", "summary", "dates", "decisions"] as string[] | null,
  failed: false,
  set: vi.fn(),
  offline: false,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/settings/chapter/meetings",
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("./who-can", () => ({
  WhoCanGroup: () => <p>Permissions</p>,
  PermissionView: () => null,
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChatOnly: () => false,
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useFeatureModule: () => ({
      ready: true,
      on: state.meetingsOn,
      canManage: state.permissions.includes("*"),
      pending: false,
      set: vi.fn(),
    }),
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
  };
});
// The sections model reads these from their own modules, not the barrel.
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMeetingTemplate: () => ({
    data: state.sections ? { sections: state.sections } : undefined,
    isPending: !state.sections && !state.failed,
    isError: state.failed,
    isFetching: false,
    error: new TypeError("Failed to fetch"),
    refetch: vi.fn(),
  }),
  useSetMeetingTemplate: () => ({ mutateAsync: state.set, isPending: false }),
}));

import { MeetingsPage } from "./meetings-page";

describe("Settings › Chapter › Meetings", () => {
  beforeEach(() => {
    state.permissions = ["*"];
    state.meetingsOn = true;
    state.sections = ["tldr", "summary", "dates", "decisions"];
    state.failed = false;
    state.offline = false;
    state.set.mockReset();
    state.set.mockResolvedValue({});
    toast.mockReset();
  });

  it("counts the sections under Rules, then Permissions", () => {
    render(<MeetingsPage />);
    expect(screen.getByRole("heading", { name: "Rules" })).toBeInTheDocument();
    expect(screen.getByText("Sections in the minutes")).toBeInTheDocument();
    expect(screen.getByText("6 of 12")).toBeInTheDocument();
    expect(screen.getByText("Permissions")).toBeInTheDocument();
  });

  it("shows only the switch while Meetings is off", () => {
    state.meetingsOn = false;
    render(<MeetingsPage />);
    expect(screen.queryByText("Sections in the minutes")).toBeNull();
  });

  it("flips a section and saves the template in its order", async () => {
    render(<MeetingsPage view="sections" />);
    expect(screen.getAllByText("Always on").length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("switch", { name: "Decisions" }));
    // The always-shown sections go with it, as today's page sends them.
    const sent = state.set.mock.calls[0]![0] as string[];
    expect(sent).toEqual(expect.arrayContaining(["tldr", "summary", "dates"]));
    expect(sent).not.toContain("decisions");
  });

  it("says a failed save", async () => {
    state.set.mockRejectedValue(new Error("boom"));
    render(<MeetingsPage view="sections" />);
    await userEvent.click(screen.getByRole("switch", { name: "Decisions" }));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringContaining("Couldn't change the sections"),
      }),
    );
  });

  it("shows the switches as facts with a lock for a role that can't change them", () => {
    state.permissions = ["members:view", "chapter-config:view"];
    render(<MeetingsPage view="sections" />);
    // Facts, never greyed switches or a sentence under them.
    expect(screen.queryByRole("switch", { name: "Decisions" })).toBeNull();
    const locks = screen.getAllByRole("button", {
      name: "Locked for your role",
    });
    expect(locks.length).toBeGreaterThan(1);
    for (const lock of locks) {
      expect(lock.parentElement).toHaveTextContent(/^(On|Off)$/);
    }
    expect(screen.queryByText(/Your role can't change these\./)).toBeNull();
  });

  it("says a failed read with a retry", () => {
    state.sections = null;
    state.failed = true;
    render(<MeetingsPage view="sections" />);
    expect(
      screen.getByText("Couldn't load the minutes sections."),
    ).toBeInTheDocument();
  });
});
