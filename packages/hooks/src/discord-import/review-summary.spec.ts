import { describe, expect, it } from "vitest";
import {
  cutoffHint,
  discordCreatedAt,
  importingMeta,
  importingRow,
  presetCutoff,
  reviewIntro,
  reviewSummary,
} from "./review-summary";
import type { StagedChannel } from "./staged";

describe("presetCutoff (#2858)", () => {
  const today = new Date(2026, 5, 15, 12);

  it("reads Everything as no cutoff, and a preset as that many years back", () => {
    expect(presetCutoff("all", "2020-01-01", today)).toBe("");
    expect(presetCutoff("1y", "", today)).toBe("2025-06-15");
    expect(presetCutoff("4y", "", today)).toBe("2022-06-15");
  });

  it("keeps the chosen date on Pick a date", () => {
    expect(presetCutoff("date", "2024-06-01", today)).toBe("2024-06-01");
  });
});

describe("discordCreatedAt", () => {
  it("reads a snowflake's creation time, and nothing from a non-id", () => {
    // Discord's own documented example id.
    expect(discordCreatedAt("175928847299117063")?.toISOString()).toBe(
      "2016-04-30T11:18:25.796Z",
    );
    expect(discordCreatedAt("not-an-id")).toBeNull();
    expect(discordCreatedAt(null)).toBeNull();
  });
});

describe("cutoffHint", () => {
  it("names the server's month and what is left out", () => {
    expect(cutoffHint(new Date(2019, 2, 4), new Date(2024, 5, 1))).toBe(
      "Your server was made in March 2019. Messages before June 1, 2024 are left out.",
    );
    expect(cutoffHint(null, null)).toBe(
      "The server's whole history comes over.",
    );
  });
});

describe("reviewIntro", () => {
  it("says who reads it, and that a large server takes a while", () => {
    expect(
      reviewIntro("bot", "Phi", { exportCount: 0, mediaCount: 0 }),
    ).toMatch(
      /^Phi, read by the Frapp bot\. It runs in the background.*A large server takes a while\.$/,
    );
    expect(
      reviewIntro("upload", null, { exportCount: 1, mediaCount: 3 }),
    ).toMatch(/^1 export and 3 media files\. It runs/);
  });
});

describe("reviewSummary", () => {
  const channels: StagedChannel[] = [
    { channelId: "1", channelName: "general", category: null },
    {
      channelId: "2",
      channelName: "news",
      category: null,
      readOnlyInDiscord: true,
    },
    { channelId: "3", channelName: "vault", category: null, readable: false },
    {
      channelId: "4",
      channelName: "cabinet",
      category: null,
      privateInDiscord: true,
    },
  ];

  it("counts what comes over, what is skipped, and what it does to roles", () => {
    const summary = reviewSummary(
      { channels },
      {
        "1": { action: "use_existing", targetChannelId: "ch-1" },
        "2": { action: "create_new", newName: "news", visibility: "chapter" },
        "3": { action: "skip" },
        "4": {
          action: "create_new",
          newName: "cabinet",
          visibility: "discord",
        },
      },
      [
        { roleId: "r1", roleName: "Exec" },
        { roleId: "r2", roleName: "Exec copy" },
      ],
      {
        r1: { action: "new", name: "Exec " },
        r2: { action: "new", name: "Exec" },
      },
      (channel) =>
        channel.channelId === "4"
          ? { roles: ["Exec (new)"], ignored: [] }
          : null,
    );
    expect(summary.importing.map((channel) => channel.channelId)).toEqual([
      "1",
      "2",
      "4",
    ]);
    expect(summary.unreadable).toBe(1);
    expect(summary.readOnlyNames).toEqual(["#news"]);
    expect(summary.created).toEqual(["Exec"]);
    expect(summary.readers).toEqual(["Exec (new)"]);
  });

  it("notes a channel only where it differs", () => {
    const names = new Map([["ch-1", "general"]]);
    const general = channels[0] as StagedChannel;
    const cabinet = channels[3] as StagedChannel;
    expect(
      importingRow(
        general,
        { action: "use_existing", targetChannelId: "ch-1" },
        names,
      ),
    ).toEqual({ name: "general", locked: false, note: "into #general" });
    expect(
      importingRow(
        cabinet,
        { action: "create_new", visibility: "chapter" },
        names,
      ).note,
    ).toBe("whole chapter");
    expect(
      importingRow(
        general,
        { action: "create_new", newName: "hall", visibility: "restricted" },
        names,
      ),
    ).toEqual({ name: "hall", locked: true, note: "restricted" });
    expect(
      importingMeta(channels, {
        "1": { action: "use_existing" },
        "4": { action: "create_new", visibility: "discord" },
      }),
    ).toBe("1 private · 1 merged");
  });
});
