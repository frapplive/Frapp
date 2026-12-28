import { describe, expect, it, vi } from "vitest";
import { channelNotificationState } from "@repo/hooks";
import {
  CHANNEL_MUTE_LENGTHS,
  END_MUTE_LABEL,
  MUTE_FOR_A_WHILE_LABEL,
} from "@repo/validation";
import type { MenuEntry } from "@repo/ui/web/menu";
import { notificationEntries } from "./notification-entries";

const NOW = new Date("2026-12-14T15:00:00Z");

const writes = () => ({ pick: vi.fn(), muteFor: vi.fn(), unmute: vi.fn() });

type Row = Exclude<MenuEntry, "separator">;
const rows = (entries: readonly MenuEntry[]) =>
  entries.filter((entry): entry is Row => entry !== "separator");

/**
 * A conversation's Notifications submenu (#7833, #7899): the one builder
 * behind every web menu that picks a level, so Mute for a while is offered
 * wherever a level is.
 */
describe("a conversation's Notifications submenu", () => {
  it("lists the levels, the one in effect checked, then Mute for a while and its lengths behind a line", () => {
    const notify = channelNotificationState(
      { channel_id: "c1", level: "all", muted_until: null } as never,
      NOW,
    );
    const on = writes();
    const entries = notificationEntries(notify, on);
    const levels = notify.levels.length;
    expect(
      entries.slice(0, levels).map((entry) => (entry as Row).label),
    ).toEqual(notify.levels.map((level) => level.label));
    expect(
      rows(entries)
        .slice(0, levels)
        .filter((entry) => entry.checked)
        .map((entry) => entry.label),
    ).toEqual(["Every message"]);
    expect(entries[levels]).toBe("separator");
    const mute = entries[levels + 1] as Row;
    expect(mute.label).toBe(MUTE_FOR_A_WHILE_LABEL);
    expect(rows(mute.submenu ?? []).map((length) => length.label)).toEqual(
      CHANNEL_MUTE_LENGTHS.map((length) => length.label),
    );
    rows(mute.submenu ?? [])[0]!.onSelect();
    expect(on.muteFor).toHaveBeenCalledWith(CHANNEL_MUTE_LENGTHS[0]!.ms);
    rows(entries)
      .find((entry) => entry.label === "Mute")
      ?.onSelect();
    expect(on.pick).toHaveBeenCalledWith("off");
  });

  it("offers the running mute's end instead, saying until when", () => {
    const notify = channelNotificationState(
      {
        channel_id: "c1",
        level: "all",
        muted_until: "2026-12-14T16:00:00Z",
      } as never,
      NOW,
    );
    const on = writes();
    const entries = notificationEntries(notify, on);
    // No level reads as picked while a mute runs: the mute says what it does.
    expect(rows(entries).some((entry) => entry.checked)).toBe(false);
    const end = entries.at(-1) as Row;
    expect(end.label).toBe(END_MUTE_LABEL);
    expect(end.detail).toBe(notify.mutedLabel);
    expect(
      rows(entries).some((entry) => entry.label === MUTE_FOR_A_WHILE_LABEL),
    ).toBe(false);
    end.onSelect();
    expect(on.unmute).toHaveBeenCalled();
  });

  it("offers no mute for a while where the server doesn't report mutes", () => {
    const notify = channelNotificationState(
      { channel_id: "c1", level: "all" } as never,
      NOW,
    );
    const entries = notificationEntries(notify, writes());
    expect(entries).not.toContain("separator");
    expect(entries).toHaveLength(notify.levels.length);
  });
});
