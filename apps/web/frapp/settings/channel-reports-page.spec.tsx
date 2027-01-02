import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Link } from "@repo/ui/web/page-move";
import { inShell, spotOf } from "@/tests/in-shell";

const state = vi.hoisted(() => ({ permissions: [] as string[] }));
const readNotices = vi.hoisted(() => vi.fn());

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("./report-queue", () => ({
  ReportQueue: ({ channelId }: { channelId?: string }) => (
    <p>The reports of {channelId}</p>
  ),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePermissionList: () => state.permissions,
  useChannels: () => ({ data: [{ id: "c1", name: "general" }] }),
  useMarkNotificationScreensSeen: readNotices,
}));

import { channelReportsAddress } from "../shell/pages";
import { ChannelReportsPage } from "./channel-reports-page";

const REVIEWER = ["members:view", "channels:manage"];

const draw = (at: string) =>
  inShell({
    at,
    draw: ({ address }) =>
      address.startsWith("/channel-reports") ? (
        <ChannelReportsPage />
      ) : (
        <main>
          <Link href={channelReportsAddress("c1")}>Reports</Link>
        </main>
      ),
  });

const queue = () => screen.queryByText("The reports of c1");

/** A channel's reports, beside its conversation (#7899). */
describe("a channel's reports", () => {
  beforeEach(() => {
    state.permissions = REVIEWER;
    readNotices.mockReset();
  });

  it("open at the side of the conversation, and close to it", async () => {
    draw("/chat?channel=c1");
    await userEvent.click(screen.getByRole("link", { name: "Reports" }));
    expect(spotOf(queue())).toBe("side");
    expect(screen.getByText("# general")).toBeInTheDocument();
    expect(spotOf(screen.getByRole("main"))).toBe("middle");
    expect(readNotices).toHaveBeenCalledWith(["chat_reports"], {
      enabled: true,
    });
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
    await waitFor(() => expect(queue()).toBeNull());
    expect(window.location.pathname + window.location.search).toBe(
      "/chat?channel=c1",
    );
  });

  it("open over their conversation from a link", () => {
    draw("/channel-reports?channel=c1");
    expect(spotOf(queue())).toBe("side");
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it("are read by nobody who can't review them", () => {
    state.permissions = ["channels:manage"];
    draw("/channel-reports?channel=c1");
    expect(queue()).toBeNull();
    expect(readNotices).not.toHaveBeenCalled();
    expect(screen.getByText("Your role can't see reports.")).toBeVisible();
  });
});
