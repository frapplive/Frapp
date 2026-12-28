import { describe, expect, it, vi } from "vitest";
import { SCHEDULE_COPY } from "@repo/hooks/scheduled-message-times";
import { draw, drawnAlike, words } from "../../testing/parts";
import { scheduledCountLook } from "./scheduled-count.look";
import { scheduledMenu, scheduledRow } from "./scheduled-count.model";
import { ScheduledCount as PhoneCount } from "./scheduled-count.phone";
import { scheduledCountStates } from "./scheduled-count.states";
import { ScheduledCount as WebCount } from "./scheduled-count.web";

vi.mock("next/link", () => ({ default: "a" }));
vi.mock("../menu/menu.web", () => ({ ContextMenu: () => null }));
vi.mock("../menu/menu.phone", () => ({ useThingMenu: () => ({}) }));
vi.mock("../haptics/haptics.phone", () => ({ selectionHaptic: vi.fn() }));

describe.each(Object.entries(scheduledCountStates))("%s", (_, props) => {
  it("looks and reads alike on both", () => {
    const web = draw(WebCount, props);
    const phone = draw(PhoneCount, props);
    const { onWeb, onPhone } = drawnAlike(
      scheduledCountLook,
      web,
      phone,
      undefined,
      { by: "touch" },
    );
    expect(onWeb).toEqual(onPhone);
    expect(onWeb.map(([part]) => part)).toEqual(["row", "mark", "words"]);
    expect(words(web)).toEqual(words(phone));
    const { failed } = props;
    expect(words(web).join(" ").includes(SCHEDULE_COPY.notSent(failed))).toBe(
      failed > 0,
    );
  });
});

const NOW = new Date(2026, 10, 4, 12);
const message = {
  content: " dues close friday ",
  send_at: new Date(2026, 10, 5, 9).toISOString(),
  status: "pending" as const,
  failure_reason: null,
  attachments: [],
  reply_to_id: null,
  thread_root_id: null,
};

describe("a row of the list", () => {
  it("is when it goes, then its words", () => {
    expect(scheduledRow(message, NOW)).toEqual({
      title: "Tomorrow at 9:00 AM",
      meta: "dues close friday",
      metaTone: "muted",
      wrap: true,
      detail: undefined,
    });
  });

  it("says why one didn't send, and still which one it is", () => {
    const row = scheduledRow(
      { ...message, status: "failed", failure_reason: "no_access" },
      NOW,
    );
    expect(row).toMatchObject({
      meta: "Not sent: you can no longer post here.",
      metaTone: "bad",
      wrap: true,
      detail: "dues close friday",
    });
  });
});

it("offers Send now only on one still waiting", () => {
  const does = { onEdit: vi.fn(), onSendNow: vi.fn(), onDelete: vi.fn() };
  const labels = (status: "pending" | "failed") =>
    scheduledMenu({ status, sending: false, ...does }).flatMap((entry) =>
      typeof entry === "object" ? [entry.label] : [],
    );
  const { edit, sendNow, delete: remove } = SCHEDULE_COPY;
  expect(labels("pending")).toEqual([edit, sendNow, remove]);
  expect(labels("failed")).toEqual([edit, remove]);
});
