import { describe, expect, it } from "vitest";
import {
  filterSlashCommands,
  paletteCommandArgs,
  getSlashCommand,
  parseNumericArg,
  parseSlashInput,
  rushSubcommandsFor,
  SLASH_COMMANDS,
  titleCommandText,
} from "./index";

describe("getSlashCommand", () => {
  it("finds a known command by exact name", () => {
    expect(getSlashCommand("event")?.name).toBe("event");
  });

  it("is case-insensitive and trims whitespace", () => {
    expect(getSlashCommand("  EVENT  ")?.name).toBe("event");
  });

  it("returns undefined for an unknown name", () => {
    expect(getSlashCommand("nope")).toBeUndefined();
  });

  it("resolves rush aliases and a chapter vocab slug to the canonical command", () => {
    expect(getSlashCommand("intake")?.name).toBe("rush");
    expect(getSlashCommand("recruitment")?.name).toBe("rush");
    expect(getSlashCommand("induction")?.name).toBe("rush");
    expect(getSlashCommand("pledging", { recruitment: "Pledging" })?.name).toBe(
      "rush",
    );
    expect(getSlashCommand("intake")?.displayName).toBe("intake");
    expect(
      getSlashCommand("rush", { recruitment: "Intake" })?.displayName,
    ).toBe("intake");
    expect(getSlashCommand("rush")?.displayName).toBeUndefined();
  });
});

describe("filterSlashCommands", () => {
  const allEnabled = () => true;
  const noneEnabled = () => false;

  it("returns every command, unmodified, for an empty query when all modules are enabled", () => {
    const result = filterSlashCommands("", allEnabled);
    expect(result).toEqual(SLASH_COMMANDS);
  });

  it("excludes commands whose required module is disabled", () => {
    const result = filterSlashCommands(
      "",
      (moduleKey) => moduleKey !== "events",
    );
    expect(result.some((command) => command.name === "event")).toBe(false);
    // announce has no requiredModule, so it survives every module gate.
    expect(result.some((command) => command.name === "announce")).toBe(true);
  });

  // #3414: the server refuses an announcement from anyone who can't post in
  // the announcements channel, so the palette doesn't offer it to them.
  it("leaves /announce out when the member can't announce, and keeps it otherwise", () => {
    const has = (canAnnounce?: boolean) =>
      filterSlashCommands("", allEnabled, { canAnnounce }).some(
        (command) => command.name === "announce",
      );
    expect(has(false)).toBe(false);
    expect(has(true)).toBe(true);
    expect(has(undefined)).toBe(true);
    expect(
      filterSlashCommands("announce", allEnabled, { canAnnounce: false }),
    ).toEqual([]);
  });

  // #4084: the server refuses a subcommand whose keys the role lacks, so the
  // palette's rush row lists only the ones it holds all of.
  describe("rush subcommands by role", () => {
    const MV = "members:view";
    const rushRow = (permissions?: readonly string[], query = "") =>
      filterSlashCommands(query, allEnabled, { permissions }).find(
        (command) => command.name === "rush",
      );
    const catalogRow = SLASH_COMMANDS.find((c) => c.name === "rush");

    it("is the catalog row for a role holding every key, or before permissions are read", () => {
      expect(
        rushRow([MV, "rush:view", "rush:add", "rush:vote", "rush:bid"]),
      ).toEqual(catalogRow);
      expect(rushRow(["*"])).toEqual(catalogRow);
      expect(rushRow(undefined)).toEqual(catalogRow);
      expect(catalogRow?.usage).toBe(
        "add @candidate | vote <candidate-id> | bid @candidate",
      );
    });

    it("lists only the subcommands the role holds", () => {
      const row = rushRow([MV, "rush:view", "rush:vote"]);
      expect(row?.usage).toBe("vote <candidate-id>");
      expect(row?.description).toBe("Vote on a candidate");

      const two = rushRow([MV, "rush:view", "rush:add", "rush:bid"]);
      expect(two?.usage).toBe("add @candidate | bid @candidate");
      expect(two?.description).toBe("Add a candidate or mark a bid given");
    });

    it("needs rush:view for vote and bid, whose names dispatch looks up, and members:view for all", () => {
      expect(rushSubcommandsFor([MV, "rush:vote", "rush:bid"])).toEqual([]);
      expect(rushSubcommandsFor(["rush:view", "rush:add", "rush:bid"])).toEqual(
        [],
      );
      expect(rushRow([MV, "rush:add", "rush:bid"])?.usage).toBe(
        "add @candidate",
      );
    });

    it("leaves the command out for a role holding none of them", () => {
      expect(rushRow([MV, "rush:view"])).toBeUndefined();
    });

    it("doesn't match a search for a subcommand the role can't use", () => {
      const addOnly = [MV, "rush:add"];
      expect(rushRow(addOnly, "bid")).toBeUndefined();
      expect(rushRow(addOnly, "vote")).toBeUndefined();
      expect(rushRow(addOnly, "add")).toBeDefined();
    });

    it("doesn't list a typed subcommand the role can't use, and keeps one it can", () => {
      const addOnly = [MV, "rush:add"];
      expect(rushRow(addOnly, "rush vote Bob")).toBeUndefined();
      expect(rushRow(addOnly, "rush bid Sam")).toBeUndefined();
      expect(rushRow(addOnly, "rush add Sam")).toBeDefined();
      // Not a subcommand: listed, and dispatch answers with the usage.
      expect(rushRow(addOnly, "rush ad Sam")).toBeDefined();
    });

    it("keeps the chapter's word on a narrowed row", () => {
      const row = filterSlashCommands("", allEnabled, {
        recruitment: "Intake",
        permissions: [MV, "rush:view", "rush:vote"],
      }).find((command) => command.name === "rush");
      expect(row?.displayName).toBe("intake");
      expect(row?.usage).toBe("vote <candidate-id>");
    });

    it("rushSubcommandsFor reads each subcommand's keys with canAll", () => {
      expect(rushSubcommandsFor([MV, "rush:view", "rush:bid"])).toEqual([
        "bid",
      ]);
      expect(rushSubcommandsFor([])).toEqual([]);
      expect(rushSubcommandsFor(undefined)).toEqual(["add", "vote", "bid"]);
    });
  });

  it("always includes commands with a null requiredModule regardless of gating", () => {
    const result = filterSlashCommands("", noneEnabled);
    expect(result.every((command) => command.requiredModule === null)).toBe(
      true,
    );
    expect(result.some((command) => command.name === "announce")).toBe(true);
  });

  it("matches by name prefix/substring", () => {
    const result = filterSlashCommands("poi", allEnabled);
    expect(result.map((command) => command.name)).toEqual(["points"]);
  });

  it("matches by description substring", () => {
    const result = filterSlashCommands("interactive card", allEnabled);
    expect(result.map((command) => command.name)).toEqual(["event"]);
  });

  it("is case-insensitive and trims the query", () => {
    const result = filterSlashCommands("  EVENT  ", allEnabled);
    expect(result.map((command) => command.name)).toEqual(["event"]);
  });

  it("keeps a command listed when its word is followed by details (#3773)", () => {
    const result = filterSlashCommands(
      "event Chapter Dinner 2026-11-20",
      allEnabled,
    );
    expect(result.map((command) => command.name)).toEqual(["event"]);
  });

  it("returns an empty list when nothing matches", () => {
    expect(filterSlashCommands("zzz-no-match", allEnabled)).toEqual([]);
  });

  it("applies module gating before the query filter, not instead of it", () => {
    // "event" matches the query but its module is disabled.
    const result = filterSlashCommands(
      "event",
      (moduleKey) => moduleKey !== "events",
    );
    expect(result).toEqual([]);
  });

  it("hides rush when the rush module is disabled", () => {
    const result = filterSlashCommands("", (moduleKey) => moduleKey !== "rush");
    expect(result.some((command) => command.name === "rush")).toBe(false);
  });

  it("matches rush aliases and surfaces the chapter vocab as displayName", () => {
    const result = filterSlashCommands("intake", allEnabled, {
      recruitment: "Intake",
    });
    expect(result).toHaveLength(1);
    expect(result[0]?.name).toBe("rush");
    expect(result[0]?.displayName).toBe("intake");
  });
});

describe("parseSlashInput", () => {
  it("parses a command with arguments", () => {
    expect(parseSlashInput("/event Formal 8pm")).toEqual({
      isSlash: true,
      command: "event",
      args: "Formal 8pm",
      raw: "/event Formal 8pm",
    });
  });

  it("parses a bare command with no arguments", () => {
    expect(parseSlashInput("/announce")).toEqual({
      isSlash: true,
      command: "announce",
      args: "",
      raw: "/announce",
    });
  });

  it("lowercases the command token", () => {
    expect(parseSlashInput("/EVENT foo").command).toBe("event");
  });

  it("treats a lone slash as an open palette with no command", () => {
    expect(parseSlashInput("/")).toEqual({
      isSlash: true,
      command: null,
      args: "",
      raw: "/",
    });
  });

  it("treats a digit-led token as no command (SLASH_PATTERN requires a leading letter), falling back to the rest as args", () => {
    expect(parseSlashInput("/123abc")).toEqual({
      isSlash: true,
      command: null,
      args: "123abc",
      raw: "/123abc",
    });
  });

  it("treats plain text as non-slash input", () => {
    expect(parseSlashInput("hello world")).toEqual({
      isSlash: false,
      command: null,
      args: "hello world",
      raw: "hello world",
    });
  });

  it("treats empty input as non-slash input", () => {
    expect(parseSlashInput("")).toEqual({
      isSlash: false,
      command: null,
      args: "",
      raw: "",
    });
  });

  it("trims surrounding whitespace from the argument string", () => {
    expect(parseSlashInput("/poll   question   opt1 opt2   ").args).toBe(
      "question   opt1 opt2",
    );
  });
});

describe("parseNumericArg", () => {
  it("parses a plain integer", () => {
    expect(parseNumericArg("5")).toBe(5);
  });

  it("parses a negative number", () => {
    expect(parseNumericArg("-3")).toBe(-3);
  });

  it("parses a decimal", () => {
    expect(parseNumericArg("2.5")).toBe(2.5);
  });

  it("trims surrounding whitespace", () => {
    expect(parseNumericArg("  7  ")).toBe(7);
  });

  it("returns null for non-numeric input", () => {
    expect(parseNumericArg("abc")).toBeNull();
  });

  it("returns null for an empty or whitespace-only string", () => {
    expect(parseNumericArg("")).toBeNull();
    expect(parseNumericArg("   ")).toBeNull();
  });

  it("returns null for undefined and null input", () => {
    expect(parseNumericArg(undefined)).toBeNull();
    expect(parseNumericArg(null)).toBeNull();
  });

  it("returns null for non-finite numeric strings", () => {
    expect(parseNumericArg("Infinity")).toBeNull();
    expect(parseNumericArg("NaN")).toBeNull();
  });
});

describe("paletteCommandArgs (#3773)", () => {
  const event = SLASH_COMMANDS.find((command) => command.name === "event")!;
  const rush = SLASH_COMMANDS.find((command) => command.name === "rush")!;

  it("hands over what follows the command's word", () => {
    expect(paletteCommandArgs("event  Chapter Dinner ", event)).toBe(
      "Chapter Dinner",
    );
    expect(paletteCommandArgs("EVENT Formal", event)).toBe("Formal");
  });

  it("is null for the bare word, another word, or a description search", () => {
    expect(paletteCommandArgs("event", event)).toBeNull();
    expect(paletteCommandArgs("eve Formal", event)).toBeNull();
    expect(paletteCommandArgs("interactive card", event)).toBeNull();
  });

  it("takes the chapter's recruitment word for rush", () => {
    expect(
      paletteCommandArgs("intake add Jordan", rush, { recruitment: "Intake" }),
    ).toBe("add Jordan");
  });
});

describe("titleCommandText", () => {
  it("writes /title as the biggest title, and /title2 and /title3 smaller", () => {
    expect(titleCommandText("/title Rush week")).toBe("# Rush week");
    expect(titleCommandText("/title2 Rush week")).toBe("## Rush week");
    expect(titleCommandText("/Title3 Rush week")).toBe("### Rush week");
  });

  it("titles only the first line, leaving the lines under it as typed", () => {
    expect(titleCommandText("/title Agenda\n- dues\n- formal")).toBe(
      "# Agenda\n- dues\n- formal",
    );
  });

  it("is null for a bare /title, another command, or plain text", () => {
    expect(titleCommandText("/title")).toBeNull();
    expect(titleCommandText("/title   ")).toBeNull();
    expect(titleCommandText("/titles Rush")).toBeNull();
    expect(titleCommandText("/constructor Rush")).toBeNull();
    expect(titleCommandText('/poll "Q" A B')).toBeNull();
    expect(titleCommandText("# Rush week")).toBeNull();
  });

  it("is in the palette, ungated by any module", () => {
    expect(getSlashCommand("title")).toMatchObject({
      requiredModule: null,
      implemented: true,
    });
  });
});
